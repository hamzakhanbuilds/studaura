/**
 * Spaced-repetition scheduling. The memory model and its weights are the FSRS-6 algorithm
 * from open-spaced-repetition/ts-fsrs (MIT), rewritten small: day-based reviews, no fuzz,
 * no learning steps. A forgotten card comes back after ten minutes.
 */
export type Grade = 1 | 2 | 3 | 4; // again, hard, good, easy

export interface Memory {
  /** Days until recall falls to 90%. */
  stability: number;
  /** 1 (easy) to 10 (hard). */
  difficulty: number;
}

export interface ReviewState {
  memory: Memory | null;
  lastReview: string | null;
}

const W = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
  1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
];
const DECAY = -W[20];
const FACTOR = Math.exp(Math.log(0.9) / DECAY) - 1;
const DAY = 86_400_000;
const MAX_DAYS = 36_500;
const AGAIN_MS = 10 * 60_000;

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const initialDifficulty = (g: Grade) => W[4] - Math.exp((g - 1) * W[5]) + 1;

export function nextMemory(memory: Memory | null, elapsedDays: number, grade: Grade): Memory {
  if (!memory) {
    return {
      stability: Math.max(W[grade - 1], 0.1),
      difficulty: clamp(initialDifficulty(grade), 1, 10),
    };
  }
  const { stability: s, difficulty: d } = memory;
  const r = Math.pow(1 + (FACTOR * elapsedDays) / s, DECAY);
  let stability: number;
  if (grade === 1) {
    const forgot = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp((1 - r) * W[14]);
    stability = clamp(s, 0.001, clamp(forgot, 0.001, MAX_DAYS));
  } else {
    const bonus = grade === 2 ? W[15] : grade === 4 ? W[16] : 1;
    const gain = Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp((1 - r) * W[10]) - 1) * bonus;
    stability = clamp(s * (1 + gain), 0.001, MAX_DAYS);
  }
  const damped = d + (-W[6] * (grade - 3) * (10 - d)) / 9;
  const difficulty = clamp(W[7] * initialDifficulty(4) + (1 - W[7]) * damped, 1, 10);
  return { stability, difficulty };
}

function elapsedDays(state: ReviewState, now: Date): number {
  if (!state.lastReview) return 0;
  return Math.max(0, Math.floor((now.getTime() - Date.parse(state.lastReview)) / DAY));
}

/** Days until the next review for a passing grade, kept in the order hard < good < easy. */
export function intervalDays(state: ReviewState, grade: 2 | 3 | 4, now: Date): number {
  const elapsed = elapsedDays(state, now);
  const days = (g: Grade) =>
    clamp(Math.round(nextMemory(state.memory, elapsed, g).stability), 1, MAX_DAYS);
  const hard = Math.min(days(2), days(3));
  const good = Math.max(days(3), hard + 1);
  const easy = Math.max(days(4), good + 1);
  return grade === 2 ? hard : grade === 3 ? good : easy;
}

export function schedule(state: ReviewState, grade: Grade, now: Date) {
  const wait = grade === 1 ? AGAIN_MS : intervalDays(state, grade, now) * DAY;
  return {
    memory: nextMemory(state.memory, elapsedDays(state, now), grade),
    lastReview: now.toISOString(),
    due: new Date(now.getTime() + wait).toISOString(),
  };
}
