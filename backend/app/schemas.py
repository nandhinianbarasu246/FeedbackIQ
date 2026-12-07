from typing import Literal

from pydantic import BaseModel, Field, field_validator

Sentiment = Literal["positive", "negative", "neutral"]
Priority = Literal["high", "medium", "low"]

MAX_REVIEWS = 40
MAX_REVIEW_CHARS = 4_000
MAX_TOTAL_CHARS = 30_000
MIN_REVIEW_CHARS = 8


class AnalyzeRequest(BaseModel):
    reviews: list[str]

    @field_validator("reviews")
    @classmethod
    def validate_reviews(cls, reviews: list[str]) -> list[str]:
        if not reviews:
            raise ValueError("Paste at least one review.")
        if len(reviews) > MAX_REVIEWS:
            raise ValueError(f"Paste at most {MAX_REVIEWS} reviews at a time.")

        cleaned: list[str] = []
        for review in reviews:
            text = review.strip()
            if not text:
                raise ValueError("Remove empty reviews before analyzing.")
            if len(text) < MIN_REVIEW_CHARS:
                raise ValueError(f"Each review needs at least {MIN_REVIEW_CHARS} characters.")
            if len(text) > MAX_REVIEW_CHARS:
                raise ValueError(f"Each review must be {MAX_REVIEW_CHARS:,} characters or fewer.")
            cleaned.append(text)

        total = sum(len(text) for text in cleaned)
        if total > MAX_TOTAL_CHARS:
            raise ValueError(f"Combined reviews must be {MAX_TOTAL_CHARS:,} characters or fewer.")
        return cleaned


class ReviewClassification(BaseModel):
    review_index: int = Field(description="1-based index matching the numbered review.")
    sentiment: Sentiment
    rationale: str = Field(description="One sentence grounded in that review.")


class Theme(BaseModel):
    name: str
    count: int = Field(description="How many reviews mention this theme.")
    sentiment: Sentiment


class PainPoint(BaseModel):
    title: str
    detail: str
    evidence_count: int = Field(description="How many reviews support this pain point.")


class Recommendation(BaseModel):
    title: str
    action: str = Field(description="A specific product change a team can make.")
    priority: Priority


class GeminiAnalysis(BaseModel):
    summary: str
    reviews: list[ReviewClassification]
    themes: list[Theme]
    pain_points: list[PainPoint]
    recommendations: list[Recommendation]


class SentimentCounts(BaseModel):
    positive: int
    negative: int
    neutral: int


class ClassifiedReview(BaseModel):
    review_index: int
    text: str
    sentiment: Sentiment
    rationale: str


class UnclassifiedReview(BaseModel):
    review_index: int
    text: str


class AnalyzeResponse(BaseModel):
    review_count: int
    classified_count: int
    summary: str
    sentiment: SentimentCounts
    reviews: list[ClassifiedReview]
    unclassified: list[UnclassifiedReview]
    themes: list[Theme]
    pain_points: list[PainPoint]
    recommendations: list[Recommendation]
