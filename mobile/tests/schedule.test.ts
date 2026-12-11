import { describe, expect, it } from "vitest";
import { intervalDays, nextMemory, schedule, type Grade, type Memory } from "../src/review/schedule";

// Reference values produced by ts-fsrs 5.4.2 (enable_short_term: false, enable_fuzz: false).
// Each step is [grade, days since last review, stability, difficulty].
const REFERENCE: [Grade, number, number, number][][] = [
  [[3, 0, 2.3065, 2.1181], [3, 2, 10.9643, 2.1112], [3, 11, 46.2802, 2.1043]],
  [[4, 0, 8.2956, 1], [2, 8, 26.7042, 4.0106], [1, 5, 1.9819, 8.0166], [3, 1, 3.6628, 8.0038]],
  [[1, 0, 0.212, 6.4133], [3, 1, 1.8868, 6.4021], [4, 3, 12.6587, 5.1851]],
  [[2, 0, 1.2931, 5.1122], [2, 1, 3.2494, 6.7405], [3, 30, 23.1542, 6.7289]],
];
const NOW = new Date("2026-12-11T09:00:00Z");
const DAY = 86_400_000;

describe("review schedule", () => {
  it("matches the FSRS memory model", () => {
    for (const run of REFERENCE) {
      let memory: Memory | null = null;
      for (const [grade, elapsed, stability, difficulty] of run) {
        memory = nextMemory(memory, elapsed, grade);
        expect(memory.stability).toBeCloseTo(stability, 3);
        expect(memory.difficulty).toBeCloseTo(difficulty, 3);
      }
    }
  });
  it("brings a forgotten card back in ten minutes", () => {
    const next = schedule({ memory: null, lastReview: null }, 1, NOW);
    expect(Date.parse(next.due) - NOW.getTime()).toBe(10 * 60_000);
  });
  it("always orders hard < good < easy", () => {
    for (const memory of [null, { stability: 0.3, difficulty: 9 }, { stability: 40, difficulty: 2 }]) {
      const state = { memory, lastReview: memory ? new Date(NOW.getTime() - DAY).toISOString() : null };
      const [hard, good, easy] = ([2, 3, 4] as const).map((g) => intervalDays(state, g, NOW));
      expect(hard).toBeGreaterThanOrEqual(1);
      expect(good).toBeGreaterThan(hard);
      expect(easy).toBeGreaterThan(good);
    }
  });
  it("sets the due date the chosen number of days ahead", () => {
    const state = { memory: null, lastReview: null };
    const next = schedule(state, 3, NOW);
    expect(Date.parse(next.due) - NOW.getTime()).toBe(intervalDays(state, 3, NOW) * DAY);
    expect(next.lastReview).toBe(NOW.toISOString());
  });
  it("treats a phone clock set backwards as no time passed", () => {
    const later = new Date(NOW.getTime() + 5 * DAY).toISOString();
    const next = schedule({ memory: { stability: 3, difficulty: 5 }, lastReview: later }, 3, NOW);
    expect(Number.isFinite(next.memory.stability)).toBe(true);
  });
});
