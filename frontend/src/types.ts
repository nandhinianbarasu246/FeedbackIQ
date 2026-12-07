export type Sentiment = "positive" | "negative" | "neutral";
export type Priority = "high" | "medium" | "low";

export type Health = {
  status: string;
  gemini_configured: boolean;
};

export type ClassifiedReview = {
  review_index: number;
  text: string;
  sentiment: Sentiment;
  rationale: string;
};

export type Theme = {
  name: string;
  count: number;
  sentiment: Sentiment;
};

export type PainPoint = {
  title: string;
  detail: string;
  evidence_count: number;
};

export type Recommendation = {
  title: string;
  action: string;
  priority: Priority;
};

export type Analysis = {
  review_count: number;
  classified_count: number;
  summary: string;
  sentiment: {
    positive: number;
    negative: number;
    neutral: number;
  };
  reviews: ClassifiedReview[];
  unclassified: { review_index: number; text: string }[];
  themes: Theme[];
  pain_points: PainPoint[];
  recommendations: Recommendation[];
};
