import logging
import time

from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from app.config import settings
from app.schemas import (
    AnalyzeResponse,
    ClassifiedReview,
    GeminiAnalysis,
    PainPoint,
    Recommendation,
    SentimentCounts,
    Theme,
    UnclassifiedReview,
)

logger = logging.getLogger("feedbackiq")

PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}
GEMINI_REQUEST_TIMEOUT_MS = 30_000
GEMINI_MAX_ATTEMPTS = 3
GEMINI_RETRY_BASE_DELAY_SECONDS = 0.5
GEMINI_MAX_RETRY_DELAY_SECONDS = 1.0
GEMINI_MAX_TOTAL_BACKOFF_SECONDS = 1.5
_client: genai.Client | None = None


class AnalysisError(Exception):
    def __init__(self, status_code: int, detail: str) -> None:
        self.status_code = status_code
        self.detail = detail
        super().__init__(detail)


def get_client() -> genai.Client:
    global _client
    if _client is None:
        _client = genai.Client(
            api_key=settings.gemini_api_key,
            http_options=types.HttpOptions(
                timeout=GEMINI_REQUEST_TIMEOUT_MS,
                retry_options=types.HttpRetryOptions(attempts=1),
            ),
        )
    return _client


def _generate_content_with_retry(
    *, model: str, contents: str, config: types.GenerateContentConfig
) -> types.GenerateContentResponse:
    """Retry only transient provider overloads, with a bounded request and wait budget."""
    client = get_client()
    total_backoff = 0.0

    for attempt in range(GEMINI_MAX_ATTEMPTS):
        try:
            return client.models.generate_content(
                model=model,
                contents=contents,
                config=config,
            )
        except errors.APIError as exc:
            if exc.code != 503 or attempt == GEMINI_MAX_ATTEMPTS - 1:
                raise

            delay = min(
                GEMINI_RETRY_BASE_DELAY_SECONDS * (2**attempt),
                GEMINI_MAX_RETRY_DELAY_SECONDS,
            )
            if total_backoff + delay > GEMINI_MAX_TOTAL_BACKOFF_SECONDS:
                raise
            time.sleep(delay)
            total_backoff += delay

    raise RuntimeError("Gemini retry loop ended without a response.")


def build_prompt(reviews: list[str]) -> str:
    blocks = [f"Review {index}:\n{review}" for index, review in enumerate(reviews, start=1)]
    return (
        "Analyze these customer reviews for a product team.\n"
        "Use only the reviews below. Do not invent metrics, quotes, or problems that the text does not support.\n"
        "Classify every review once, using its review number as review_index.\n"
        "A theme count is the number of reviews that mention that topic.\n"
        "Return at most 3 pain points, ordered from most severe to least severe.\n"
        "Recommendations must be concrete product changes tied to the reviews.\n"
        "If the evidence is thin, say so in the summary.\n\n"
        + "\n\n".join(blocks)
    )


def _redact(text: str) -> str:
    key = settings.gemini_api_key.strip()
    if key and key in text:
        return text.replace(key, "[redacted]")
    return text


def _gemini_message(exc: errors.APIError) -> tuple[int, str]:
    message = _redact((exc.message or "").strip())
    if exc.code in (401, 403):
        return 503, "Gemini rejected the API key. Check GEMINI_API_KEY in backend/.env."
    if exc.code == 429:
        return 429, "Gemini rate limit reached. Wait a moment and try again."
    if exc.code == 503:
        return 503, "Gemini is temporarily experiencing high demand. Please try again shortly."
    if exc.code == 404 or "not found" in message.lower():
        return (
            502,
            f"Gemini model '{settings.gemini_model}' is unavailable. "
            "Set GEMINI_MODEL in backend/.env to a model your key can access.",
        )
    if message:
        return 502, f"Gemini could not complete the analysis. {message[:300]}"
    return 502, "Gemini could not complete the analysis."


def _coerce(response: types.GenerateContentResponse) -> GeminiAnalysis:
    parsed = response.parsed
    if isinstance(parsed, GeminiAnalysis):
        return parsed
    if parsed is not None:
        try:
            return GeminiAnalysis.model_validate(parsed)
        except ValidationError as exc:
            raise AnalysisError(
                502,
                "Gemini returned an analysis that did not match the expected structure. Try again.",
            ) from exc

    text = (response.text or "").strip()
    if not text:
        raise AnalysisError(502, "Gemini returned an empty analysis. Try again with fewer reviews.")
    try:
        return GeminiAnalysis.model_validate_json(text)
    except ValidationError as exc:
        raise AnalysisError(
            502,
            "Gemini returned an analysis that did not match the expected structure. Try again.",
        ) from exc


def build_response(reviews: list[str], raw: GeminiAnalysis) -> AnalyzeResponse:
    summary = raw.summary.strip()
    if not summary:
        raise AnalysisError(502, "Gemini returned an analysis without a summary. Try again.")

    classified: dict[int, ClassifiedReview] = {}
    for item in raw.reviews:
        index = item.review_index
        if index < 1 or index > len(reviews) or index in classified:
            continue
        classified[index] = ClassifiedReview(
            review_index=index,
            text=reviews[index - 1],
            sentiment=item.sentiment,
            rationale=item.rationale.strip()[:400],
        )

    if not classified:
        raise AnalysisError(502, "Gemini did not classify any of the reviews. Try again.")

    ordered = [classified[index] for index in sorted(classified)]
    unclassified = [
        UnclassifiedReview(review_index=index, text=reviews[index - 1])
        for index in range(1, len(reviews) + 1)
        if index not in classified
    ]

    themes: list[Theme] = []
    seen: set[str] = set()
    for theme in sorted(raw.themes, key=lambda item: item.count, reverse=True):
        name = theme.name.strip()
        key = name.casefold()
        if not name or key in seen or theme.count < 1:
            continue
        seen.add(key)
        themes.append(
            Theme(name=name, count=min(theme.count, len(ordered)), sentiment=theme.sentiment)
        )
        if len(themes) == 8:
            break

    pain_points: list[PainPoint] = []
    # The model prompt asks for severity order. Use evidence counts as the primary
    # ranking and retain that model-provided order when evidence is tied.
    ranked_points = sorted(
        enumerate(raw.pain_points),
        key=lambda pair: (-max(pair[1].evidence_count, 0), pair[0]),
    )
    for _, point in ranked_points:
        title = point.title.strip()
        detail = point.detail.strip()
        if not title or not detail:
            continue
        pain_points.append(
            PainPoint(
                title=title,
                detail=detail,
                evidence_count=max(0, min(point.evidence_count, len(ordered))),
            )
        )
        if len(pain_points) == 3:
            break

    recommendations: list[Recommendation] = []
    ranked_recs = sorted(
        enumerate(raw.recommendations),
        key=lambda pair: (PRIORITY_RANK.get(pair[1].priority, 9), pair[0]),
    )
    for _, rec in ranked_recs:
        title = rec.title.strip()
        action = rec.action.strip()
        if not title or not action:
            continue
        recommendations.append(Recommendation(title=title, action=action, priority=rec.priority))
        if len(recommendations) == 5:
            break

    return AnalyzeResponse(
        review_count=len(reviews),
        classified_count=len(ordered),
        summary=summary,
        sentiment=SentimentCounts(
            positive=sum(1 for review in ordered if review.sentiment == "positive"),
            negative=sum(1 for review in ordered if review.sentiment == "negative"),
            neutral=sum(1 for review in ordered if review.sentiment == "neutral"),
        ),
        reviews=ordered,
        unclassified=unclassified,
        themes=themes,
        pain_points=pain_points,
        recommendations=recommendations,
    )


def analyze_reviews(reviews: list[str]) -> AnalyzeResponse:
    if not settings.gemini_api_key.strip():
        raise AnalysisError(
            503,
            "GEMINI_API_KEY is not configured. Add it to backend/.env and restart the API.",
        )
    if not settings.gemini_model.strip():
        raise AnalysisError(503, "GEMINI_MODEL is empty. Set it in backend/.env and restart the API.")

    try:
        response = _generate_content_with_retry(
            model=settings.gemini_model.strip(),
            contents=build_prompt(reviews),
            config=types.GenerateContentConfig(
                system_instruction=(
                    "You are a precise product feedback analyst. "
                    "Ground every conclusion in the supplied reviews."
                ),
                response_mime_type="application/json",
                response_schema=GeminiAnalysis,
                temperature=0.2,
                max_output_tokens=8192,
            ),
        )
    except errors.APIError as exc:
        status, detail = _gemini_message(exc)
        logger.warning("Gemini API error %s", status)
        raise AnalysisError(status, detail) from exc
    except TimeoutError as exc:
        raise AnalysisError(504, "Gemini took too long to respond. Try fewer reviews.") from exc
    except Exception as exc:
        logger.exception("Unexpected analysis failure")
        message = _redact(str(exc))
        if "timed out" in message.lower() or "timeout" in message.lower():
            raise AnalysisError(504, "Gemini took too long to respond. Try fewer reviews.") from exc
        raise AnalysisError(502, "The analysis request failed before a result was returned.") from exc

    return build_response(reviews, _coerce(response))
