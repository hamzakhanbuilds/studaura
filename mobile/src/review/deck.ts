import type { MobileAnkiCard } from "@/export/anki";
import type { ReviewState } from "./schedule";

export interface ReviewCard extends MobileAnkiCard, ReviewState {
  id: string;
  due: string;
  createdAt: string;
}

export interface CardStore {
  saveCard(card: ReviewCard): Promise<void>;
  listCards(): Promise<ReviewCard[]>;
}

/** Add a card, or refresh its answer while keeping what the student has already learned. */
export async function saveFlashcard(
  store: CardStore,
  input: MobileAnkiCard,
  now = new Date(),
): Promise<void> {
  const id = input.question.trim().toLowerCase();
  const old = (await store.listCards()).find((c) => c.id === id);
  await store.saveCard({
    memory: null,
    lastReview: null,
    due: now.toISOString(),
    createdAt: now.toISOString(),
    ...old,
    ...input,
    question: input.question.trim(),
    // The source is shown under the card, so the on-screen citation tags are not needed.
    answer: input.answer.replace(/\s*\[c\d+\]/g, "").trim(),
    id,
  });
}

/** Cards ready to review, the longest-waiting first. */
export function dueCards(cards: ReviewCard[], now = new Date()): ReviewCard[] {
  return cards
    .filter((c) => Date.parse(c.due) <= now.getTime())
    .sort((a, b) => a.due.localeCompare(b.due));
}
