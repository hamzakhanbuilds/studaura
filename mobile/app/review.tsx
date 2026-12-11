import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { exportAnkiCards } from "@/export/anki";
import { dueCards, type ReviewCard } from "@/review/deck";
import { intervalDays, schedule, type Grade } from "@/review/schedule";
import { openLibrary } from "@/storage/library";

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

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => (reduceMotion.current = v));
    void openLibrary().then(async ({ store }) => setQueue(dueCards(await store.listCards())));
  }, []);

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
      drag.setValue(0);
      turn.setValue(0);
      setFlipped(false);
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

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {queue && !card && (
        <View style={styles.done}>
          <Text style={styles.doneTitle}>All caught up</Text>
          <Text style={styles.caption}>Nothing to review right now. Come back tomorrow.</Text>
        </View>
      )}

      {card && (
        <>
          <Text style={styles.caption}>
            {queue.length} card{queue.length === 1 ? "" : "s"} to go
          </Text>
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
            <Pressable accessibilityRole="button" onPress={flip} style={styles.card}>
              <Text style={styles.side}>{flipped ? "Answer" : "Question"}</Text>
              <Text style={flipped ? styles.answer : styles.question}>
                {flipped ? card.answer : card.question}
              </Text>
              <Text style={styles.caption}>
                {flipped
                  ? `${card.fileName}, page ${card.pageNumber}`
                  : "Think of your answer, then tap to check"}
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
                    style={[styles.grade, g === 1 && styles.again]}
                  >
                    <Text style={styles.gradeText}>{label}</Text>
                    <Text style={styles.gradeWait}>{waitLabel(card, g, now)}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.hint}>Or swipe: right for Good, left for Again</Text>
            </>
          ) : (
            <Pressable accessibilityRole="button" onPress={flip} style={styles.show}>
              <Text style={styles.showText}>Show answer</Text>
            </Pressable>
          )}
        </>
      )}

      {message && (
        <Text accessibilityLiveRegion="polite" style={styles.hint}>
          {message}
        </Text>
      )}

      {queue && (
        <Pressable accessibilityRole="button" onPress={() => void exportAll()} style={styles.link}>
          <Text style={styles.linkText}>Export all cards to Anki</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 14 },
  caption: { fontSize: 13, color: "#6E685F", lineHeight: 18 },
  card: {
    minHeight: 280,
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E5E0D5",
    padding: 20,
    justifyContent: "space-between",
    gap: 16,
  },
  side: { fontSize: 12, fontWeight: "700", color: "#14532D" },
  question: { fontSize: 22, fontWeight: "600", color: "#18181B", lineHeight: 30 },
  answer: { fontSize: 16, color: "#18181B", lineHeight: 24 },
  row: { flexDirection: "row", gap: 8 },
  grade: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#14532D",
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
  },
  again: { borderColor: "#9F1239" },
  gradeText: { fontSize: 14, fontWeight: "700", color: "#18181B" },
  gradeWait: { fontSize: 12, color: "#6E685F" },
  show: { backgroundColor: "#14532D", borderRadius: 8, paddingVertical: 13, alignItems: "center" },
  showText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  hint: { fontSize: 12, color: "#6E685F", textAlign: "center" },
  done: { alignItems: "center", gap: 6, paddingVertical: 60 },
  doneTitle: { fontSize: 20, fontWeight: "700", color: "#18181B" },
  link: { alignItems: "center", paddingVertical: 10 },
  linkText: { color: "#14532D", fontSize: 13, fontWeight: "600" },
});
