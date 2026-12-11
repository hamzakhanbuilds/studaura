// Letters, combining marks (e.g. Devanagari matras), digits and underscore, in any script.
export const TOKEN_RE = /[\p{L}\p{M}\p{N}_]+/gu;

// Filler and question words appear in almost every paragraph, so they must never decide
// which passage answers a question.
export const STOPWORDS = new Set(
  (
    "a an and are as at be been being but by can could did do does doing for from had has have " +
    "how i if in into is it its me my no not of on or our please so some such tell than that the " +
    "their them then there these they this those to us was we were what when where which while who " +
    "whom whose why will with would you your about also any explain describe define meaning mean " +
    "simple words give list name state write short note notes briefly brief detail"
  ).split(" "),
);

/** Reduce common English endings so "absorbs", "absorbing" and "absorbed" match. */
export function stem(word: string): string {
  const w = word.toLowerCase();
  if (w.length <= 3) return w;
  if (w.endsWith("ies") && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith("ing") && w.length > 5) return w.slice(0, -3);
  if (w.endsWith("ed") && w.length > 4) return w.slice(0, -2);
  if (w.endsWith("es") && w.length > 4) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) return w.slice(0, -1);
  return w;
}

/** The words of a question that carry meaning, in order, without repeats. */
export function queryTerms(query: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tok of query.toLowerCase().match(TOKEN_RE) ?? []) {
    if (STOPWORDS.has(tok) || seen.has(tok)) continue;
    seen.add(tok);
    out.push(tok);
  }
  return out;
}

/** Share of the question's meaningful words that appear in a passage, from 0 to 1. */
export function coverage(query: string, text: string): number {
  const wanted = queryTerms(query).map(stem);
  if (wanted.length === 0) return 0;
  const have = new Set((text.toLowerCase().match(TOKEN_RE) ?? []).map(stem));
  const found = wanted.filter((t) => have.has(t)).length;
  return Math.round((found / wanted.length) * 1000) / 1000;
}

/**
 * Re-rank search hits by how much of the question each one actually covers, and put that
 * share in `score`, so the answer check sees real relevance instead of list position.
 */
export function rankByCoverage<T extends { text: string; score: number; bm25_rank: number }>(
  query: string,
  hits: T[],
): T[] {
  return hits
    .map((h) => ({ ...h, score: coverage(query, h.text) }))
    .sort((a, b) => b.score - a.score || a.bm25_rank - b.bm25_rank)
    .map((h, i) => ({ ...h, bm25_rank: i + 1 }));
}
