const SENTENCE_END = /[.!?।。？！]["')\]]?$/;

/**
 * Text recognition returns a printed page line by line. Quoting half a line makes a poor
 * answer and a worse flashcard, so lines are joined into passages that end on a sentence.
 */
export function joinLines(lines: string[], minLength = 200, maxLength = 600): string[] {
  const passages: string[] = [];
  let current = "";
  for (const raw of lines) {
    const line = raw.replace(/\s+/g, " ").trim();
    if (!line) continue;
    if (!current) current = line;
    else if (/\p{L}-$/u.test(current) && /^\p{Ll}/u.test(line)) current = current.slice(0, -1) + line;
    else current += ` ${line}`;
    if (current.length >= maxLength || (current.length >= minLength && SENTENCE_END.test(current))) {
      passages.push(current);
      current = "";
    }
  }
  if (current) passages.push(current);
  return passages;
}
