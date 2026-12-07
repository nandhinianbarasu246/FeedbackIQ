export const MAX_REVIEWS = 40;
export const MAX_REVIEW_CHARS = 4000;
export const MAX_TOTAL_CHARS = 30000;
export const MIN_REVIEW_CHARS = 8;

export const SAMPLE_REVIEWS = `Search is fast and the keyboard shortcuts save me time every day. I can find a note without leaving the keyboard.

Mobile sync dropped my edits twice this week. I wrote a meeting recap on the train and it never showed up on my laptop.

The free plan is usable, though history stops at 30 days. I am not sure that limit is obvious before you hit it.

The new editor is calm and easy to read. Font size and spacing make long notes much less tiring.

Export to PDF drops images. The text arrives, but screenshots I attached are blank pages.

Sharing a notebook with a teammate takes too many steps. I had to create a link, set permissions, then resend it after it expired.`;

export function splitReviews(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [];
  }
  if (/\n\s*\n/.test(trimmed)) {
    return trimmed
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter(Boolean);
  }
  return trimmed
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function reviewIssues(reviews: string[]): string[] {
  if (reviews.length === 0) {
    return ["Paste at least one review."];
  }
  const issues: string[] = [];
  if (reviews.length > MAX_REVIEWS) {
    issues.push(`Paste at most ${MAX_REVIEWS} reviews at a time.`);
  }
  if (reviews.some((review) => review.length < MIN_REVIEW_CHARS)) {
    issues.push(`Each review needs at least ${MIN_REVIEW_CHARS} characters.`);
  }
  if (reviews.some((review) => review.length > MAX_REVIEW_CHARS)) {
    issues.push(`Each review must be ${MAX_REVIEW_CHARS.toLocaleString()} characters or fewer.`);
  }
  const total = reviews.reduce((sum, review) => sum + review.length, 0);
  if (total > MAX_TOTAL_CHARS) {
    issues.push(`Combined reviews must be ${MAX_TOTAL_CHARS.toLocaleString()} characters or fewer.`);
  }
  return issues;
}
