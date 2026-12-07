import type { Analysis, Health } from "./types";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return isCount(value) && value > 0;
}

function isSentiment(value: unknown): value is Analysis["reviews"][number]["sentiment"] {
  return value === "positive" || value === "negative" || value === "neutral";
}

function isPriority(value: unknown): value is Analysis["recommendations"][number]["priority"] {
  return value === "high" || value === "medium" || value === "low";
}

function isAnalysis(value: unknown): value is Analysis {
  if (!isObject(value) || !isObject(value.sentiment)) return false;
  const sentiment = value.sentiment;
  if (!isCount(value.review_count) || !isCount(value.classified_count) || !isString(value.summary)) {
    return false;
  }
  if (![sentiment.positive, sentiment.negative, sentiment.neutral].every(isCount)) return false;
  if (!Array.isArray(value.reviews) || !value.reviews.every((item) =>
    isObject(item) && isPositiveInteger(item.review_index) && isString(item.text) &&
    isSentiment(item.sentiment) && isString(item.rationale))) return false;
  if (!Array.isArray(value.unclassified) || !value.unclassified.every((item) =>
    isObject(item) && isPositiveInteger(item.review_index) && isString(item.text))) return false;
  if (!Array.isArray(value.themes) || !value.themes.every((item) =>
    isObject(item) && isString(item.name) && isCount(item.count) && isSentiment(item.sentiment))) return false;
  if (!Array.isArray(value.pain_points) || !value.pain_points.every((item) =>
    isObject(item) && isString(item.title) && isString(item.detail) && isCount(item.evidence_count))) return false;
  if (!Array.isArray(value.recommendations) || !value.recommendations.every((item) =>
    isObject(item) && isString(item.title) && isString(item.action) && isPriority(item.priority))) {
    return false;
  }

  const analysis = value as unknown as Analysis;
  const classifiedIndices = analysis.reviews.map((item) => item.review_index);
  const unclassifiedIndices = analysis.unclassified.map((item) => item.review_index);
  const allIndices = [...classifiedIndices, ...unclassifiedIndices];
  return analysis.review_count > 0 &&
    analysis.classified_count > 0 && analysis.classified_count <= analysis.review_count &&
    analysis.reviews.length === analysis.classified_count &&
    analysis.unclassified.length === analysis.review_count - analysis.classified_count &&
    analysis.sentiment.positive + analysis.sentiment.negative + analysis.sentiment.neutral === analysis.classified_count &&
    allIndices.length === analysis.review_count &&
    new Set(allIndices).size === allIndices.length &&
    allIndices.every((index) => index <= analysis.review_count) &&
    analysis.themes.every((theme) => theme.count <= analysis.classified_count) &&
    analysis.pain_points.every((point) => point.evidence_count <= analysis.classified_count);
}

function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
  return `${base}${path}`;
}

function detailFromBody(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("detail" in body)) {
    return null;
  }
  const detail = (body as { detail: unknown }).detail;
  if (typeof detail === "string" && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: unknown }).msg);
        }
        return "";
      })
      .filter(Boolean);
    if (messages.length > 0) {
      return messages.join(" ");
    }
  }
  return null;
}

export async function fetchHealth(): Promise<Health | null> {
  try {
    const response = await fetch(apiUrl("/health"));
    if (!response.ok) {
      return null;
    }
    const body: unknown = await response.json();
    if (!isObject(body) || body.status !== "ok" || typeof body.gemini_configured !== "boolean") {
      return null;
    }
    return body as Health;
  } catch {
    return null;
  }
}

export async function analyzeReviews(reviews: string[]): Promise<Analysis> {
  let response: Response;
  try {
    response = await fetch(apiUrl("/api/analyze"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reviews }),
    });
  } catch {
    throw new Error("Could not reach the FeedbackIQ API. Start the backend on port 8000.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(detailFromBody(body) ?? "The analysis request failed.");
  }
  if (!isAnalysis(body)) {
    throw new Error("The FeedbackIQ API returned an unexpected analysis response. Please try again.");
  }
  return body;
}
