import unittest
from unittest.mock import Mock, patch

from fastapi.testclient import TestClient

from google.genai import errors

from app.analyzer import AnalysisError, _gemini_message, analyze_reviews, build_response, get_client
from app.config import settings
from app.main import app
from app.schemas import GeminiAnalysis


class ApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_health(self) -> None:
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertIsInstance(body["gemini_configured"], bool)

    def test_rejects_empty_list(self) -> None:
        response = self.client.post("/api/analyze", json={"reviews": []})
        self.assertEqual(response.status_code, 422)
        self.assertIn("at least one", response.json()["detail"])

    def test_rejects_short_review(self) -> None:
        response = self.client.post("/api/analyze", json={"reviews": ["nope"]})
        self.assertEqual(response.status_code, 422)

    def test_missing_key(self) -> None:
        original = settings.gemini_api_key
        settings.gemini_api_key = ""
        try:
            response = self.client.post(
                "/api/analyze",
                json={"reviews": ["The checkout button failed twice and I had to restart the app."]},
            )
            self.assertEqual(response.status_code, 503)
            self.assertIn("GEMINI_API_KEY", response.json()["detail"])
        finally:
            settings.gemini_api_key = original

    def test_build_response_counts_real_classifications(self) -> None:
        reviews = [
            "Search is fast and the shortcuts save me time every day.",
            "Mobile sync dropped my edits twice this week.",
            "The free plan is usable, though history stops at 30 days.",
        ]
        raw = GeminiAnalysis.model_validate(
            {
                "summary": "Customers like search, and sync is the main problem.",
                "reviews": [
                    {"review_index": 1, "sentiment": "positive", "rationale": "Praises search and shortcuts."},
                    {"review_index": 2, "sentiment": "negative", "rationale": "Lost edits during sync."},
                    {"review_index": 3, "sentiment": "neutral", "rationale": "Accepts the plan with a limit."},
                    {"review_index": 9, "sentiment": "positive", "rationale": "Out of range and ignored."},
                ],
                "themes": [
                    {"name": "Sync", "count": 20, "sentiment": "negative"},
                    {"name": "Search", "count": 1, "sentiment": "positive"},
                    {"name": "Empty", "count": 0, "sentiment": "neutral"},
                ],
                "pain_points": [
                    {"title": "Lost edits", "detail": "Mobile sync drops changes.", "evidence_count": 20},
                    {"title": "Extra", "detail": "Should be trimmed.", "evidence_count": 1},
                    {"title": "History cap", "detail": "Free history ends at 30 days.", "evidence_count": 1},
                    {"title": "Fourth", "detail": "Dropped.", "evidence_count": 4},
                ],
                "recommendations": [
                    {"title": "Fix sync", "action": "Retry failed mobile writes before discarding them.", "priority": "high"},
                ],
            }
        )
        result = build_response(reviews, raw)
        self.assertEqual(result.classified_count, 3)
        self.assertEqual(result.sentiment.positive, 1)
        self.assertEqual(result.sentiment.negative, 1)
        self.assertEqual(result.sentiment.neutral, 1)
        self.assertEqual([theme.name for theme in result.themes], ["Sync", "Search"])
        self.assertEqual(result.themes[0].count, result.classified_count)
        self.assertEqual(result.pain_points[0].evidence_count, result.classified_count)
        self.assertEqual(
            [point.title for point in result.pain_points],
            ["Lost edits", "Fourth", "Extra"],
        )
        self.assertEqual(len(result.pain_points), 3)
        self.assertEqual(result.recommendations[0].priority, "high")

    def test_high_demand_error_is_retryable_service_unavailable(self) -> None:
        error = errors.APIError(
            503,
            {"error": {"message": "This model is currently experiencing high demand."}},
        )
        status, detail = _gemini_message(error)
        self.assertEqual(status, 503)
        self.assertIn("high demand", detail)

    @staticmethod
    def _provider_error(code: int) -> errors.APIError:
        return errors.APIError(
            code,
            {"error": {"code": code, "message": "mock provider error"}},
        )

    @staticmethod
    def _valid_gemini_response() -> Mock:
        response = Mock()
        response.parsed = GeminiAnalysis.model_validate(
            {
                "summary": "Reviews show a clear customer experience.",
                "reviews": [
                    {"review_index": 1, "sentiment": "positive", "rationale": "The review is positive."}
                ],
                "themes": [],
                "pain_points": [],
                "recommendations": [],
            }
        )
        response.text = None
        return response

    def test_retries_503_then_succeeds(self) -> None:
        original_key = settings.gemini_api_key
        settings.gemini_api_key = "test-key"
        client = Mock()
        client.models.generate_content.side_effect = [
            self._provider_error(503),
            self._valid_gemini_response(),
        ]
        try:
            with patch("app.analyzer.get_client", return_value=client), patch(
                "app.analyzer.time.sleep"
            ) as sleep:
                result = analyze_reviews(["This experience is excellent and works every day."])
            self.assertEqual(result.classified_count, 1)
            self.assertEqual(client.models.generate_content.call_count, 2)
            sleep.assert_called_once_with(0.5)
        finally:
            settings.gemini_api_key = original_key

    def test_client_disables_sdk_retries_to_prevent_duplicate_attempts(self) -> None:
        original_key = settings.gemini_api_key
        settings.gemini_api_key = "test-key"
        try:
            with patch("app.analyzer._client", None), patch("app.analyzer.genai.Client") as factory:
                get_client()
            options = factory.call_args.kwargs["http_options"]
            self.assertEqual(options.retry_options.attempts, 1)
            self.assertEqual(options.timeout, 30_000)
        finally:
            settings.gemini_api_key = original_key

    def test_503_retry_exhaustion_is_bounded(self) -> None:
        original_key = settings.gemini_api_key
        settings.gemini_api_key = "test-key"
        client = Mock()
        client.models.generate_content.side_effect = [
            self._provider_error(503),
            self._provider_error(503),
            self._provider_error(503),
        ]
        try:
            with patch("app.analyzer.get_client", return_value=client), patch(
                "app.analyzer.time.sleep"
            ) as sleep:
                with self.assertRaises(AnalysisError) as raised:
                    analyze_reviews(["This experience is excellent and works every day."])
            self.assertEqual(raised.exception.status_code, 503)
            self.assertEqual(client.models.generate_content.call_count, 3)
            self.assertEqual([call.args[0] for call in sleep.call_args_list], [0.5, 1.0])
        finally:
            settings.gemini_api_key = original_key

    def test_non_retryable_provider_errors_are_not_retried(self) -> None:
        original_key = settings.gemini_api_key
        settings.gemini_api_key = "test-key"
        expected_statuses = {400: 502, 401: 503, 403: 503, 404: 502, 429: 429, 500: 502}
        try:
            for code, expected_status in expected_statuses.items():
                with self.subTest(code=code):
                    client = Mock()
                    client.models.generate_content.side_effect = self._provider_error(code)
                    with patch("app.analyzer.get_client", return_value=client), patch(
                        "app.analyzer.time.sleep"
                    ) as sleep:
                        with self.assertRaises(AnalysisError) as raised:
                            analyze_reviews(["This experience is excellent and works every day."])
                    self.assertEqual(raised.exception.status_code, expected_status)
                    client.models.generate_content.assert_called_once()
                    sleep.assert_not_called()
        finally:
            settings.gemini_api_key = original_key


if __name__ == "__main__":
    unittest.main()
