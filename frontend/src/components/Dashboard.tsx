import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Analysis, Sentiment } from "../types";

const SENTIMENT_COLOR: Record<Sentiment, string> = {
  positive: "#1f7a56",
  negative: "#c84b32",
  neutral: "#a8742a",
};

const SENTIMENT_LABEL: Record<Sentiment, string> = {
  positive: "Positive",
  negative: "Negative",
  neutral: "Neutral",
};

const PRIORITY_STYLE = {
  high: "bg-coral/10 text-coral",
  medium: "bg-gold/15 text-gold",
  low: "bg-pine/10 text-pine",
} as const;

type DashboardProps = {
  result: Analysis | null;
  loading: boolean;
};

function percent(count: number, total: number): string {
  if (total === 0) {
    return "0%";
  }
  return `${Math.round((count / total) * 100)}%`;
}

export function Dashboard({ result, loading }: DashboardProps) {
  if (loading) {
    return (
      <section className="rounded-3xl border border-line bg-paper p-8" aria-live="polite">
        <p className="font-display text-3xl text-ink">Reading the reviews</p>
        <p className="mt-2 max-w-xl text-mist">
          Gemini is classifying sentiment, grouping themes, and drafting recommendations from the
          text you pasted.
        </p>
        <div className="mt-8 space-y-3">
          <div className="h-3 w-2/3 animate-pulse rounded-full bg-line" />
          <div className="h-3 w-full animate-pulse rounded-full bg-line" />
          <div className="h-3 w-5/6 animate-pulse rounded-full bg-line" />
        </div>
      </section>
    );
  }

  if (!result) {
    return (
      <section className="rounded-3xl border border-dashed border-line bg-paper/70 p-8">
        <p className="text-xs font-semibold tracking-[0.18em] text-mist uppercase">Dashboard</p>
        <h2 className="mt-3 font-display text-4xl text-ink">Analysis appears here</h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {[
            ["01", "Paste reviews", "Separate each customer review with a blank line."],
            ["02", "Ask Gemini", "Sentiment, themes, and pain points come back as structured data."],
            ["03", "Act on it", "Use the top pain points and recommendations with your team."],
          ].map(([step, title, copy]) => (
            <li key={step} className="rounded-2xl bg-canvas px-4 py-5">
              <p className="font-display text-2xl text-gold">{step}</p>
              <p className="mt-2 font-semibold">{title}</p>
              <p className="mt-1 text-sm leading-6 text-mist">{copy}</p>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  const total = result.classified_count;
  const sentimentData = (["positive", "negative", "neutral"] as const)
    .map((name) => ({
      name: SENTIMENT_LABEL[name],
      value: result.sentiment[name],
      fill: SENTIMENT_COLOR[name],
    }))
    .filter((item) => item.value > 0);

  return (
    <div className="space-y-5" aria-live="polite">
      <section className="rounded-3xl border border-line bg-paper px-6 py-7 sm:px-8">
        <p className="text-xs font-semibold tracking-[0.18em] text-mist uppercase">Summary</p>
        <p className="mt-3 max-w-3xl font-display text-3xl leading-tight text-ink sm:text-4xl">
          {result.summary}
        </p>
        <p className="mt-4 text-sm text-mist">
          {result.classified_count} of {result.review_count} reviews classified by Gemini.
        </p>
      </section>

      <section className="grid gap-3 sm:grid-cols-4">
        <Stat label="Reviews" value={String(result.review_count)} hint="submitted" />
        <Stat
          label="Positive"
          value={percent(result.sentiment.positive, total)}
          hint={`${result.sentiment.positive} reviews`}
        />
        <Stat
          label="Negative"
          value={percent(result.sentiment.negative, total)}
          hint={`${result.sentiment.negative} reviews`}
        />
        <Stat
          label="Neutral"
          value={percent(result.sentiment.neutral, total)}
          hint={`${result.sentiment.neutral} reviews`}
        />
      </section>

      <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-3xl border border-line bg-paper p-5">
          <h3 className="font-semibold">Sentiment</h3>
          <p className="mt-1 text-sm text-mist">Share of classified reviews</p>
          <div className="mt-2 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={sentimentData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={62}
                  outerRadius={88}
                  paddingAngle={3}
                  stroke="none"
                >
                  {sentimentData.map((entry) => (
                    <Cell key={entry.name} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <ul className="flex flex-wrap gap-4 text-sm">
            {(["positive", "negative", "neutral"] as const).map((name) => (
              <li key={name} className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ background: SENTIMENT_COLOR[name] }}
                />
                {SENTIMENT_LABEL[name]} · {result.sentiment[name]}
              </li>
            ))}
          </ul>
        </article>

        <article className="rounded-3xl border border-line bg-paper p-5">
          <h3 className="font-semibold">Themes</h3>
          <p className="mt-1 text-sm text-mist">How many reviews mention each topic</p>
          {result.themes.length === 0 ? (
            <p className="mt-10 text-sm text-mist">No recurring themes stood out in these reviews.</p>
          ) : (
            <div className="mt-2 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={result.themes}
                  layout="vertical"
                  margin={{ left: 8, right: 12, top: 8, bottom: 8 }}
                >
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={112}
                    tick={{ fontSize: 12 }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" radius={[0, 6, 6, 0]}>
                    {result.themes.map((theme) => (
                      <Cell key={theme.name} fill={SENTIMENT_COLOR[theme.sentiment]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </article>
      </section>

      <section className="rounded-3xl border border-line bg-paper p-6">
        <h3 className="font-semibold">Top customer pain points</h3>
        {result.pain_points.length === 0 ? (
          <p className="mt-4 text-sm text-mist">No distinct pain points were identified.</p>
        ) : (
          <ol className="mt-4 grid gap-4 lg:grid-cols-3">
            {result.pain_points.map((point, index) => (
              <li key={point.title} className="rounded-2xl bg-canvas px-4 py-5">
                <p className="font-display text-2xl text-coral">{String(index + 1).padStart(2, "0")}</p>
                <p className="mt-2 font-semibold">{point.title}</p>
                <p className="mt-2 text-sm leading-6 text-mist">{point.detail}</p>
                {point.evidence_count > 0 ? (
                  <p className="mt-3 text-xs font-semibold tracking-wide text-ink uppercase">
                    Cited in {point.evidence_count}{" "}
                    {point.evidence_count === 1 ? "review" : "reviews"}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-paper p-6">
        <h3 className="font-semibold">Product recommendations</h3>
        {result.recommendations.length === 0 ? (
          <p className="mt-4 text-sm text-mist">No recommendations were returned for these reviews.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {result.recommendations.map((item) => (
              <li key={item.title} className="rounded-2xl border border-line px-4 py-4">
                <div className="flex flex-wrap items-center gap-3">
                  <p className="font-semibold">{item.title}</p>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide uppercase ${PRIORITY_STYLE[item.priority]}`}
                  >
                    {item.priority}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-6 text-mist">{item.action}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-paper p-6">
        <h3 className="font-semibold">Review breakdown</h3>
        <ul className="mt-4 divide-y divide-line">
          {result.reviews.map((review) => (
            <li key={review.review_index} className="py-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-mist">Review {review.review_index}</span>
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
                  style={{ background: SENTIMENT_COLOR[review.sentiment] }}
                >
                  {SENTIMENT_LABEL[review.sentiment]}
                </span>
              </div>
              <p className="mt-2 text-sm leading-6">{review.text}</p>
              {review.rationale ? (
                <p className="mt-2 text-sm leading-6 text-mist">{review.rationale}</p>
              ) : null}
            </li>
          ))}
        </ul>
        {result.unclassified.length > 0 ? (
          <p className="mt-2 text-sm text-coral">
            {result.unclassified.length}{" "}
            {result.unclassified.length === 1 ? "review was" : "reviews were"} not classified:{" "}
            {result.unclassified.map((review) => review.review_index).join(", ")}.
          </p>
        ) : null}
      </section>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <article className="rounded-2xl border border-line bg-paper px-4 py-4">
      <p className="text-xs font-semibold tracking-[0.16em] text-mist uppercase">{label}</p>
      <p className="mt-2 font-display text-3xl">{value}</p>
      <p className="mt-1 text-sm text-mist">{hint}</p>
    </article>
  );
}
