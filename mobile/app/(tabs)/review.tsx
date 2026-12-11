import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { exportAnkiCards } from "@/export/anki";
import { dueCards, type ReviewCard } from "@/review/deck";
import { intervalDays, schedule, type Grade } from "@/review/schedule";
import { openLibrary } from "@/storage/library";
import { Button, EmptyState, Hero, ProgressBar, Screen, tap } from "@/ui/kit";
import { colors, shadow } from "@/ui/theme";

const SWIPE = 90;
const nativeDriver = Platform.OS !== "web";

function waitLabel(card: ReviewCard, grade: Grade, now: Date): string {
  if (grade === 1) return "10 min";
  const days = intervalDays(card, grade, now);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"}`;
  if (days < 365) return `${Math.round(days / 30)} mo`;
  return `${(days / 365).toFixed(1)} yr`;
}

const GRADES: [Grade, string][] = [
  [1, "Again"],
  [2, "Hard"],
  [3, "Good"],
  [4, "Easy"],
];

export default function ReviewScreen() {
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const drag = useRef(new Animated.Value(0)).current;
  const turn = useRef(new Animated.Value(0)).current;
  const reduceMotion = useRef(false);
  const busy = useRef(false);

  const [total, setTotal] = useState(0);
  const [doneCount, setDoneCount] = useState(0);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
  }, []);

  // Reload each time the tab opens, so newly saved cards show up.
  useFocusEffect(
    useCallback(() => {
      void openLibrary().then(async ({ store }) => {
        const all = await store.listCards();
        const due = dueCards(all);
        setTotal(all.length);
        setQueue(due);
        setDoneCount(0);
        setFlipped(false);
      });
    }, []),
  );

  const card = queue?.[0];

  function flip() {
    if (reduceMotion.current) {
      setFlipped((f) => !f);
      return;
    }
    const half = (toValue: number) =>
      Animated.timing(turn, { toValue, duration: 120, useNativeDriver: nativeDriver });
    half(1).start(() => {
      setFlipped((f) => !f);
      turn.setValue(-1);
      half(0).start();
    });
  }

  async function grade(g: Grade) {
    if (!card || busy.current) return;
    busy.current = true;
    try {
      const updated = { ...card, ...schedule(card, g, new Date()) };
      const { store } = await openLibrary();
      await store.saveCard(updated);
      tap();
      drag.setValue(0);
      turn.setValue(0);
      setFlipped(false);
      if (g !== 1) setDoneCount((n) => n + 1);
      setMessage(null);
      // A forgotten card is asked again before the session ends.
      setQueue((q) => (q ? [...q.slice(1), ...(g === 1 ? [updated] : [])] : q));
    } catch {
      setMessage("That answer couldn't be saved. Please try again.");
      drag.setValue(0);
    } finally {
      busy.current = false;
    }
  }

  // The responder is created once, so it reads the current card through a ref.
  const latest = useRef({ flipped, grade });
  latest.current = { flipped, grade };

  const pan = useRef(
    PanResponder.create({
      // Swiping grades the card, so it only works once the answer has been seen.
      onMoveShouldSetPanResponder: (_, g) =>
        latest.current.flipped && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_, g) => drag.setValue(g.dx),
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) > SWIPE) void latest.current.grade(g.dx > 0 ? 3 : 1);
        else Animated.spring(drag, { toValue: 0, useNativeDriver: nativeDriver }).start();
      },
      onPanResponderTerminate: () => drag.setValue(0),
    }),
  ).current;

  async function exportAll() {
    try {
      const { store } = await openLibrary();
      const cards = await store.listCards();
      if (cards.length === 0) {
        setMessage("There are no flashcards to export yet.");
        return;
      }
      await exportAnkiCards(cards);
    } catch {
      setMessage("Exporting needs the StudAura app on your phone.");
    }
  }

  const now = new Date();

  const left = queue?.length ?? 0;

  return (
    <Screen
      header={
        <Hero
          title="Review"
          subtitle={card ? `${left} card${left === 1 ? "" : "s"} to go` : `${total} flashcard${total === 1 ? "" : "s"} saved`}
        >
          {card ? <ProgressBar value={doneCount / Math.max(1, doneCount + left)} /> : null}
        </Hero>
      }
    >
      {queue && !card && total === 0 && (
        <EmptyState
          icon="layers"
          title="No flashcards yet"
          text="Ask a question, then tap 'Save as flashcard'. StudAura schedules reviews so you remember for longer."
        >
          <Button label="Ask a question" icon="sparkles" onPress={() => router.push("/ask")} style={{ alignSelf: "stretch", marginTop: 6 }} />
        </EmptyState>
      )}

      {queue && !card && total > 0 && (
        <EmptyState icon="checkmark-done" title="All caught up" text={doneCount ? `Nice work: ${doneCount} reviewed. Come back later for the next ones.` : "Nothing is due right now. StudAura will bring cards back just before you'd forget them."} />
      )}

      {card && (
        <>
          <Animated.View
            {...pan.panHandlers}
            style={{
              transform: [
                { perspective: 900 },
                { translateX: drag },
                { rotate: drag.interpolate({ inputRange: [-300, 300], outputRange: ["-8deg", "8deg"] }) },
                { rotateY: turn.interpolate({ inputRange: [-1, 1], outputRange: ["-90deg", "90deg"] }) },
              ],
            }}
          >
            <Pressable accessibilityRole="button" onPress={flip} style={[styles.card, flipped && styles.cardBack]}>
              <View style={[styles.sidePill, flipped && { backgroundColor: colors.amber }]}>
                <Text style={[styles.side, flipped && { color: colors.navy }]}>{flipped ? "ANSWER" : "QUESTION"}</Text>
              </View>
              <Text style={flipped ? styles.answer : styles.question}>{flipped ? card.answer : card.question}</Text>
              <Text style={[styles.caption, flipped && { color: "#B8C4DC" }]}>
                {flipped ? `${card.fileName} · page ${card.pageNumber}` : "Think of your answer, then tap to check"}
              </Text>
            </Pressable>
          </Animated.View>

          {flipped ? (
            <>
              <View style={styles.row}>
                {GRADES.map(([g, label]) => (
                  <Pressable
                    key={g}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}, see again in ${waitLabel(card, g, now)}`}
                    onPress={() => void grade(g)}
                    style={({ pressed }) => [styles.grade, { backgroundColor: GRADE_COLORS[g][0] }, pressed && { opacity: 0.8 }]}
                  >
                    <Text style={[styles.gradeText, { color: GRADE_COLORS[g][1] }]}>{label}</Text>
                    <Text style={[styles.gradeWait, { color: GRADE_COLORS[g][1] }]}>{waitLabel(card, g, now)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.hint}>Or swipe: right for Good, left for Again</Text>
            </>
          ) : (
            <Button label="Show answer" icon="eye" onPress={flip} />
          )}
        </>
      )}

      {message && (
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {message}
        </Text>
      )}

      {total > 0 && (
        <Pressable accessibilityRole="button" onPress={() => void exportAll()} style={styles.link}>
          <Text style={styles.linkText}>Export all cards to Anki</Text>
        </Pressable>
      )}
    </Screen>
  );
}

const GRADE_COLORS: Record<Grade, [string, string]> = {
  1: [colors.redSoft, colors.red],
  2: [colors.amberSoft, colors.amberDeep],
  3: [colors.greenSoft, colors.green],
  4: [colors.blueSoft, colors.blue],
};

const styles = StyleSheet.create({
  caption: { fontSize: 13, color: colors.muted, lineHeight: 18 },
  card: {
    minHeight: 300,
    backgroundColor: colors.surface,
    borderRadius: 26,
    padding: 24,
    justifyContent: "space-between",
    gap: 18,
    ...shadow,
  },
  cardBack: { backgroundColor: colors.navy2 },
  sidePill: { alignSelf: "flex-start", backgroundColor: colors.blueSoft, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 },
  side: { fontSize: 11, fontWeight: "800", color: colors.navy2, letterSpacing: 0.8 },
  question: { fontSize: 24, fontWeight: "700", color: colors.ink, lineHeight: 32, letterSpacing: -0.3 },
  answer: { fontSize: 18, color: "#fff", lineHeight: 27 },
  row: { flexDirection: "row", gap: 8 },
  grade: { flex: 1, borderRadius: 16, paddingVertical: 12, alignItems: "center", gap: 2 },
  gradeText: { fontSize: 15, fontWeight: "800" },
  gradeWait: { fontSize: 12, fontWeight: "600" },
  hint: { fontSize: 12, color: colors.muted, textAlign: "center" },
  link: { alignItems: "center", paddingVertical: 10 },
  linkText: { color: colors.blue, fontSize: 14, fontWeight: "700" },
});
