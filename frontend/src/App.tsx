import { useEffect, useMemo, useState, type FormEvent } from "react";
import { analyzeReviews, fetchHealth } from "./api";
import { Dashboard } from "./components/Dashboard";
import { SAMPLE_REVIEWS, reviewIssues, splitReviews } from "./reviews";
import type { Analysis, Health } from "./types";

function App() {
  const [draft, setDraft] = useState("");
  const [health, setHealth] = useState<Health | null | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);

  useEffect(() => {
    let active = true;
    fetchHealth().then((next) => {
      if (active) {
        setHealth(next);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const reviews = useMemo(() => splitReviews(draft), [draft]);
  const issues = useMemo(() => (draft.trim() ? reviewIssues(reviews) : []), [draft, reviews]);
  const characters = reviews.reduce((sum, review) => sum + review.length, 0);

  async function runAnalysis(nextReviews: string[]) {
    const nextIssues = reviewIssues(nextReviews);
    if (nextIssues.length > 0) {
      setError(nextIssues[0] ?? "Check the reviews and try again.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const analysis = await analyzeReviews(nextReviews);
      setResult(analysis);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The analysis request failed.");
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await runAnalysis(reviews);
  }

  const statusLabel =
    health === undefined
      ? "Checking API"
      : health === null
        ? "API offline"
        : health.gemini_configured
          ? "Gemini ready"
          : "Gemini key missing";

  return (
    <div className="min-h-screen">
      <header className="border-b border-ink/10 bg-ink text-cream">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-lime font-display text-sm text-ink">
              IQ
            </span>
            <div>
              <p className="font-display text-2xl leading-none">FeedbackIQ</p>
              <p className="mt-1 text-sm text-cream/70">Product feedback analysis</p>
            </div>
          </div>
          <p
            className={`rounded-full px-3 py-1 text-xs font-semibold tracking-wide uppercase ${
              health?.gemini_configured ? "bg-lime text-ink" : "bg-white/10 text-cream"
            }`}
          >
            {statusLabel}
          </p>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[340px_minmax(0,1fr)]">
        <form
          onSubmit={onSubmit}
          className="h-fit rounded-3xl border border-line bg-paper p-5 lg:sticky lg:top-6"
        >
          <label htmlFor="reviews" className="font-semibold">
            Customer reviews
          </label>
          <p className="mt-1 text-sm leading-6 text-mist">
            Paste one review per block. Separate reviews with a blank line. A single line per review
            also works.
          </p>
          <textarea
            id="reviews"
            value={draft}
            disabled={loading}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="The onboarding was quick, but export failed when I attached a screenshot."
            className="mt-4 min-h-80 w-full resize-y rounded-2xl border border-line bg-canvas px-3 py-3 text-sm leading-6 outline-none focus:border-ink"
          />
          <p className="mt-2 text-xs text-mist">
            {reviews.length} {reviews.length === 1 ? "review" : "reviews"} · {characters.toLocaleString()}{" "}
            characters
          </p>
          {issues.length > 0 ? <p className="mt-2 text-sm text-coral">{issues[0]}</p> : null}
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="submit"
              disabled={loading || reviews.length === 0 || issues.length > 0}
              className="rounded-full bg-ink px-4 py-3 text-sm font-semibold text-lime disabled:cursor-not-allowed disabled:opacity-40"
            >
              {loading ? "Analyzing…" : "Analyze reviews"}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                setDraft(SAMPLE_REVIEWS);
                setError(null);
              }}
              className="rounded-full border border-line px-4 py-3 text-sm font-semibold text-ink"
            >
              {draft.trim() ? "Replace with sample reviews" : "Insert sample reviews"}
            </button>
          </div>
          <p className="mt-4 text-xs leading-5 text-mist">
            Reviews are sent to your backend, then to Gemini. The API key stays in backend/.env and
            is never sent to the browser. Nothing is stored.
          </p>
        </form>

        <div className="min-w-0 space-y-4">
          {error ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-coral/30 bg-coral/10 px-4 py-3 text-sm text-coral" role="alert">
              <p>{error}</p>
              <button
                type="button"
                disabled={loading || reviews.length === 0 || issues.length > 0}
                onClick={() => void runAnalysis(reviews)}
                className="rounded-full border border-coral/40 px-3 py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Retry analysis
              </button>
            </div>
          ) : null}
          {health === null ? (
            <p className="rounded-2xl border border-line bg-paper px-4 py-3 text-sm text-mist">
              The API is not running. From the backend folder, start it with uvicorn on port 8000.
            </p>
          ) : null}
          {health && !health.gemini_configured ? (
            <p className="rounded-2xl border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-ink">
              Add GEMINI_API_KEY to backend/.env and restart the API before analyzing.
            </p>
          ) : null}
          <Dashboard result={result} loading={loading} />
        </div>
      </main>
    </div>
  );
}

export default App;
