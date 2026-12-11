import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { answerFromNotes, type AnswerResult } from "@/answer/ask";
import { detectDeviceTier } from "@/core/deviceTier";
import { isModelDownloaded, modelPath } from "@/generation/localModel";
import { saveFlashcard } from "@/review/deck";
import { queryTerms, stem } from "@/retrieval/terms";
import { SAMPLE_QUESTIONS, SAMPLE_SOURCE_ID } from "@/samples/photosynthesis";
import {
  BACKEND_LABELS,
  buildProvider,
  loadSettings,
  type AiSettings,
} from "@/settings/aiSettings";
import { openLibrary } from "@/storage/library";
import {
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  Hero,
  Notice,
  Screen,
  tap,
} from "@/ui/kit";
import { explainRefusal } from "@/ui/plain";
import { colors, radius, type } from "@/ui/theme";
import { Reveal } from "@/ui/motion";
import { useStudy } from "@/ui/useStudy";

function modeLabel(s: AiSettings | null, ready: boolean) {
  if (!s || s.mode === "offline")
    return { text: "Notes only", icon: "document-text" as const };
  if (s.mode === "phone")
    return {
      text: ready ? "On-phone AI" : "On-phone AI (not downloaded)",
      icon: "phone-portrait" as const,
    };
  return {
    text: s.apiKey ? BACKEND_LABELS[s.backend].name : "Cloud AI (no key)",
    icon: "cloud" as const,
  };
}

/** Split an answer into text and citation markers so pages can be shown inline. */
function pieces(answer: string) {
  return answer.split(/(\[c\d+\])/g).filter(Boolean);
}

export default function AskScreen() {
  const { sources } = useStudy();
  const [query, setQuery] = useState("");
  const [asked, setAsked] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [modelReady, setModelReady] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void loadSettings().then(setSettings);
      void isModelDownloaded()
        .then(setModelReady)
        .catch(() => setModelReady(false));
    }, []),
  );

  async function ask(q?: string) {
    const text = (q ?? query).trim();
    if (!text) return;
    if (q) setQuery(q);
    tap();
    setBusy(true);
    setError(null);
    setSaved(null);
    setAsked(text);
    try {
      const { store } = await openLibrary();
      const s = settings ?? (await loadSettings());
      const profile = await detectDeviceTier({ isOnline: true });
      const provider = buildProvider(s, {
        memoryBytes: profile.totalMemoryBytes,
        modelReady,
        modelPath: modelPath(),
      });
      setResult(await answerFromNotes({ query: text, store, provider }));
    } catch {
      setError(
        "Your notes couldn't be opened. Close and reopen StudAura, then try again.",
      );
      setResult(null);
    } finally {
      setBusy(false);
    }
  }

  async function saveCard() {
    if (!result?.verification.verified) return;
    const first = Object.values(result.verification.citations)[0];
    if (!first) return;
    const { store } = await openLibrary();
    await saveFlashcard(store, {
      question: asked,
      answer: result.verification.answer,
      fileName: first.file_name,
      pageNumber: first.page_number,
      paragraphIndex: first.paragraph_index,
    });
    tap();
    setSaved("Saved to your flashcards. Review it from the Review tab.");
  }

  const mode = modeLabel(settings, modelReady);
  const v = result?.verification;
  const cites = v ? Object.values(v.citations) : [];
  const wanted = new Set(queryTerms(asked).map(stem));
  const hasSample = sources.some((s) => s.source_id === SAMPLE_SOURCE_ID);

  return (
    <Screen
      header={
        <Hero
          title="Ask your notes"
          subtitle="Answers come only from what you've added."
        >
          <View style={styles.askBox}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="e.g. What do stomata do?"
              placeholderTextColor={colors.faint}
              style={styles.askInput}
              returnKeyType="search"
              onSubmitEditing={() => void ask()}
              accessibilityLabel="Your question"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Ask"
              onPress={() => void ask()}
              disabled={busy || !query.trim()}
              style={[
                styles.askBtn,
                (!query.trim() || busy) && { opacity: 0.5 },
              ]}
            >
              {busy ? (
                <ActivityIndicator color={colors.navy} />
              ) : (
                <Ionicons name="arrow-up" size={22} color={colors.navy} />
              )}
            </Pressable>
          </View>
          <Pressable
            onPress={() => router.push("/settings")}
            style={styles.modeRow}
            accessibilityRole="button"
          >
            <Ionicons name={mode.icon} size={14} color="#B8C4DC" />
            <Text style={styles.modeText}>Answering with: {mode.text}</Text>
            <Ionicons name="chevron-forward" size={14} color="#B8C4DC" />
          </Pressable>
        </Hero>
      }
    >
      {sources.length === 0 ? (
        <EmptyState
          icon="sparkles"
          title="Add notes first"
          text="StudAura answers only from your own notes, so add a page or two to start."
        >
          <Button
            label="Add notes"
            icon="add"
            onPress={() => router.push("/scan")}
            style={{ alignSelf: "stretch", marginTop: 6 }}
          />
        </EmptyState>
      ) : (
        !result &&
        !busy && (
          <View style={{ gap: 10 }}>
            <Text style={styles.label}>{hasSample ? "TRY ONE" : "TIPS"}</Text>
            {hasSample ? (
              <View style={styles.chips}>
                {SAMPLE_QUESTIONS.map((q) => (
                  <Chip key={q} label={q} onPress={() => void ask(q)} />
                ))}
              </View>
            ) : (
              <Card style={{ gap: 8 }}>
                <Text style={styles.tip}>
                  • Use words that appear in your notes.
                </Text>
                <Text style={styles.tip}>
                  • Ask one thing at a time: "What is osmosis?"
                </Text>
                <Text style={styles.tip}>
                  • Every answer links to the page it came from.
                </Text>
              </Card>
            )}
          </View>
        )
      )}

      {error && <Notice text={error} tone="red" />}

      {busy && (
        <Card style={{ alignItems: "center", gap: 10, paddingVertical: 28 }}>
          <ActivityIndicator color={colors.navy2} />
          <Text style={styles.tip}>
            {settings?.mode === "phone"
              ? "Thinking on your phone… the first answer takes a little longer."
              : "Searching your notes…"}
          </Text>
        </Card>
      )}

      {result && v && !busy && (
        <>
          <Reveal key={asked}>
            <Card style={{ gap: 14 }}>
              <View style={styles.answerHead}>
                <Text style={styles.q} numberOfLines={3}>
                  {asked}
                </Text>
                {v.verified ? (
                  <Badge label="CHECKED" tone="green" />
                ) : (
                  <Badge label="NOT IN NOTES" tone="amber" />
                )}
              </View>
              {v.verified ? (
                <Text style={styles.answer} selectable>
                  {pieces(v.answer).map((p, i) => {
                    const m = /^\[(c\d+)\]$/.exec(p);
                    if (!m) return <Text key={i}>{p}</Text>;
                    const c = v.citations[m[1]];
                    return (
                      <Text key={i} style={styles.cite}>
                        {` p.${c?.page_number ?? "?"} `}
                      </Text>
                    );
                  })}
                </Text>
              ) : (
                <Text style={styles.refused}>{explainRefusal(v.reason)}</Text>
              )}
              {v.verified && (
                <View style={styles.footRow}>
                  <Ionicons
                    name={result.usedAi ? "sparkles" : "document-text"}
                    size={14}
                    color={colors.muted}
                  />
                  <Text style={styles.foot}>
                    {result.usedAi
                      ? `Written by ${mode.text}, checked against your notes`
                      : "Your notes' own words"}
                  </Text>
                </View>
              )}
              {v.verified && (
                <Button
                  label={saved ? "Saved" : "Save as flashcard"}
                  icon={saved ? "checkmark-circle" : "bookmark"}
                  tone={saved ? "soft" : "primary"}
                  disabled={!!saved}
                  onPress={() => void saveCard()}
                />
              )}
            </Card>
          </Reveal>

          {result.notice && <Notice text={result.notice} tone="amber" />}
          {saved && <Notice text={saved} tone="green" />}

          {cites.length > 0 && <Text style={styles.label}>SOURCES</Text>}
          {cites.map((c, ci) => (
            <Reveal key={c.marker + asked} index={ci + 1}>
              <Pressable
                key={c.marker}
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: "/note/[id]",
                    params: { id: c.source_id },
                  })
                }
              >
                <Card style={{ gap: 10 }}>
                  <View style={styles.srcHead}>
                    <View style={styles.pageTag}>
                      <Text style={styles.pageTagText}>
                        PAGE {c.page_number}
                      </Text>
                    </View>
                    <Text style={styles.srcName} numberOfLines={1}>
                      {c.file_name}
                    </Text>
                    <Ionicons
                      name="open-outline"
                      size={16}
                      color={colors.faint}
                    />
                  </View>
                  <Text style={styles.quote}>
                    {c.verbatim_quote.split(/(\s+)/).map((w, i) => {
                      const word = w
                        .toLowerCase()
                        .replace(/[^\p{L}\p{N}]/gu, "");
                      const hit = word.length > 0 && wanted.has(stem(word));
                      return (
                        <Text key={i} style={hit ? styles.mark : undefined}>
                          {w}
                        </Text>
                      );
                    })}
                  </Text>
                </Card>
              </Pressable>
            </Reveal>
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  askBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  askInput: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: 10 },
  askBtn: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: colors.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  modeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: -6,
  },
  modeText: { color: "#B8C4DC", fontSize: 13, fontWeight: "600" },
  label: { ...type.tiny, color: colors.muted, marginTop: 4 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tip: { ...type.small, color: colors.muted },
  answerHead: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  q: { ...type.heading, color: colors.ink, flex: 1 },
  answer: { fontSize: 17, lineHeight: 27, color: colors.ink },
  cite: {
    backgroundColor: colors.amberSoft,
    color: colors.amberDeep,
    fontWeight: "800",
    fontSize: 13,
  },
  refused: { ...type.body, color: colors.muted },
  footRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  foot: { fontSize: 12, color: colors.muted, fontWeight: "600" },
  srcHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  srcName: { flex: 1, fontSize: 14, fontWeight: "700", color: colors.ink },
  pageTag: {
    backgroundColor: colors.navy2,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pageTagText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  quote: { ...type.small, color: colors.muted, lineHeight: 21 },
  mark: { backgroundColor: "#FFE7A8", color: colors.ink, fontWeight: "600" },
});
