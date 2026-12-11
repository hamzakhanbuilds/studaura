import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { detectDeviceTier, type DeviceProfile } from "@/core/deviceTier";
import { buildOfflineDraft } from "@/generation/offlineDraft";
import {
  FreeCloudProvider,
  type FreeCloudBackend,
} from "@/generation/providers/freeCloudProvider";
import type { RetrievedChunk, SourceRecord } from "@/ingestion/models";
import { extractChunksFromImage } from "@/ingestion/ocr";
import {
  buildSampleNotes,
  SAMPLE_QUESTIONS,
  SAMPLE_SOURCE_ID,
} from "@/samples/photosynthesis";
import { dueCards, saveFlashcard } from "@/review/deck";
import { openLibrary } from "@/storage/library";
import { describeDevice, explainRefusal } from "@/ui/plain";
import {
  CitationVerifier,
  type VerificationResult,
} from "@/verification/verifier";

const verifier = new CitationVerifier({ minScore: 0.2, minOverlap: 0.2 });

export default function MobileHomeScreen() {
  const [profile, setProfile] = useState<DeviceProfile | null>(null);
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<RetrievedChunk[]>([]);
  const [verification, setVerification] = useState<VerificationResult | null>(
    null,
  );
  const [cloudBackend, setCloudBackend] = useState<FreeCloudBackend>("gemini");
  const [apiKey, setApiKey] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [persistent, setPersistent] = useState(true);
  const [showCloud, setShowCloud] = useState(false);
  const [cardCounts, setCardCounts] = useState({ total: 0, due: 0 });

  const refreshCards = useCallback(async () => {
    const { store } = await openLibrary();
    const cards = await store.listCards();
    setCardCounts({ total: cards.length, due: dueCards(cards).length });
  }, []);

  // Recount when coming back from a review session.
  useFocusEffect(
    useCallback(() => {
      refreshCards().catch(() => {});
    }, [refreshCards]),
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const detected = await detectDeviceTier({ isOnline: true });
      if (active) setProfile(detected);
      try {
        const library = await openLibrary();
        const existing = await library.store.listSources();
        if (active) {
          setPersistent(library.persistent);
          setSources(existing);
        }
      } catch {
        // Web/test environments without native expo-sqlite still render cleanly.
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  async function handleLoadSample() {
    const { source, chunks } = buildSampleNotes();
    const { store } = await openLibrary();
    await store.indexSourceAndChunks(source, chunks);
    setSources(await store.listSources());
    setStatusMsg("Sample notes added. Tap a question below to try it.");
  }

  async function handleCameraScan() {
    setStatusMsg(null);
    try {
      const ImagePicker = await import("expo-image-picker");
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setStatusMsg("StudAura needs the camera to scan your notes. You can allow it in Settings.");
        return;
      }
      const capture = await ImagePicker.launchCameraAsync({ quality: 0.85 });
      if (capture.canceled || !capture.assets[0]) return;

      const sourceId = `scan-${Date.now()}`;
      const fileName = `scan_${new Date().toISOString().slice(0, 10)}.jpg`;
      const chunks = await extractChunksFromImage(capture.assets[0].uri, {
        sourceId,
        fileName,
        pageNumber: 1,
      });
      const { store } = await openLibrary();
      await store.indexSourceAndChunks(
        {
          source_id: sourceId,
          file_name: fileName,
          file_type: "ocr",
          chunk_count: chunks.length,
          created_at: new Date().toISOString(),
        },
        chunks,
      );
      setSources(await store.listSources());
      setStatusMsg(
        chunks.length > 0
          ? `Added ${chunks.length} passage${chunks.length === 1 ? "" : "s"} from your photo.`
          : "We couldn't read any text. Try a sharper, well-lit photo.",
      );
    } catch {
      setStatusMsg(
        "Scanning isn't available here. Install the StudAura app on your phone to scan notes.",
      );
    }
  }

  async function handleSearchAndVerify(asked?: string) {
    const trimmed = (asked ?? query).trim();
    if (asked) setQuery(asked);
    if (!trimmed) return;
    setStatusMsg(null);

    let retrieved: RetrievedChunk[];
    try {
      const { store } = await openLibrary();
      retrieved = await store.searchBM25(trimmed, { topK: 5 });
    } catch (err) {
      setHits([]);
      setVerification(null);
      setStatusMsg(
        "Your notes library couldn't open. Close and reopen StudAura, then try again.",
      );
      return;
    }
    setHits(retrieved);

    if (retrieved.length === 0) {
      setVerification(verifier.verify("", []));
      return;
    }

    // Tier 1: offline search only (no API key supplied)
    if (!apiKey.trim()) {
      setVerification(verifier.verify(buildOfflineDraft(retrieved), retrieved));
      return;
    }

    // Tier 2: send ONLY top-3 retrieved chunks to user-supplied free cloud key,
    // then run the Deterministic Citation Gate on-phone.
    try {
      const provider = new FreeCloudProvider({
        backend: cloudBackend,
        apiKey,
      });
      const rawAnswer = await provider.synthesize({
        query: trimmed,
        chunks: retrieved.slice(0, 3),
      });
      setVerification(verifier.verify(rawAnswer, retrieved));
    } catch {
      setStatusMsg(
        "The free AI key didn't work, so here is the matching passage instead. Check the key and try again.",
      );
      setVerification(verifier.verify(buildOfflineDraft(retrieved), retrieved));
    }
  }

  async function handleSaveCard() {
    if (!verification || !verification.verified) return;
    const first = Object.values(verification.citations)[0];
    if (!first) return;
    try {
      const { store } = await openLibrary();
      await saveFlashcard(
        store,
        {
          question: query.trim() || "Verified Concept",
          answer: verification.answer,
          fileName: first.file_name,
          pageNumber: first.page_number,
          paragraphIndex: first.paragraph_index,
        },
      );
      await refreshCards();
      setStatusMsg("Saved to your flashcards.");
    } catch {
      setStatusMsg("That flashcard couldn't be saved. Please try again.");
    }
  }

  const hasSample = sources.some((s) => s.source_id === SAMPLE_SOURCE_ID);
  const citations = verification ? Object.values(verification.citations) : [];

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>StudAura</Text>
          <Text style={styles.lead}>
            Ask questions about your own notes. Every answer shows the page it came from,
            and StudAura never makes things up.
          </Text>
          <Text style={styles.subtitle}>{describeDevice(profile)}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Your notes ({sources.length})</Text>
          <Pressable
            accessibilityRole="button"
            style={styles.primaryBtn}
            onPress={() => void handleCameraScan()}
          >
            <Text style={styles.primaryBtnText}>📷 Scan a page with your camera</Text>
          </Pressable>
          {!hasSample && (
            <Pressable
              accessibilityRole="button"
              style={styles.secondaryBtn}
              onPress={() => void handleLoadSample()}
            >
              <Text style={styles.secondaryBtnText}>No notes handy? Try sample biology notes</Text>
            </Pressable>
          )}
          {sources.map((src) => (
            <Text key={src.source_id} style={styles.sourceItem}>
              • {src.file_name} ({src.chunk_count} section{src.chunk_count === 1 ? "" : "s"})
            </Text>
          ))}
          {!persistent && (
            <Text style={styles.caption}>
              Preview mode: notes stay only until you close this page.
            </Text>
          )}
        </View>

        {cardCounts.total > 0 && (
          <View style={styles.card}>
            <Text style={styles.sectionLabel}>Flashcards ({cardCounts.total})</Text>
            <Pressable
              accessibilityRole="button"
              style={styles.forestBtn}
              onPress={() => router.push("/review")}
            >
              <Text style={styles.primaryBtnText}>
                {cardCounts.due > 0
                  ? `Review ${cardCounts.due} card${cardCounts.due === 1 ? "" : "s"}`
                  : "Nothing due today"}
              </Text>
            </Pressable>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>Ask your notes</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void handleSearchAndVerify()}
            returnKeyType="search"
            accessibilityLabel="Your question"
            placeholder="For example: What is chlorophyll?"
            style={styles.input}
          />
          {hasSample && (
            <View style={styles.wrapRow}>
              {SAMPLE_QUESTIONS.map((q) => (
                <Pressable
                  key={q}
                  accessibilityRole="button"
                  onPress={() => void handleSearchAndVerify(q)}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>{q}</Text>
                </Pressable>
              ))}
            </View>
          )}
          <Pressable
            accessibilityRole="button"
            style={styles.forestBtn}
            onPress={() => void handleSearchAndVerify()}
          >
            <Text style={styles.primaryBtnText}>Ask</Text>
          </Pressable>

          {verification && (
            <View
              style={[
                styles.resultBox,
                verification.verified ? styles.verifiedBox : styles.refusedBox,
              ]}
            >
              <Text style={styles.statusPill}>
                {verification.verified ? "✓ Found in your notes" : "Not found in your notes"}
              </Text>
              <Text style={styles.answerText}>{verification.answer}</Text>
              {!verification.verified && (
                <Text style={styles.caption}>{explainRefusal(verification.reason)}</Text>
              )}
              {citations.map((c) => (
                <Text key={c.marker} style={styles.hitLine}>
                  [{c.marker}] {c.file_name}, page {c.page_number}
                </Text>
              ))}

              {verification.verified && (
                <Pressable
                  accessibilityRole="button"
                  style={styles.secondaryBtn}
                  onPress={() => void handleSaveCard()}
                >
                  <Text style={styles.secondaryBtnText}>Save as flashcard</Text>
                </Pressable>
              )}
            </View>
          )}

          {hits.length > 1 && (
            <View style={styles.hitsBox}>
              <Text style={styles.caption}>Other places your notes mention this:</Text>
              {hits.slice(1, 4).map((h) => (
                <Text key={h.chunk_id} style={styles.hitLine}>
                  • {h.file_name}, page {h.page_number}
                </Text>
              ))}
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ expanded: showCloud }}
            onPress={() => setShowCloud((v) => !v)}
          >
            <Text style={styles.sectionLabel}>
              {showCloud ? "▾" : "▸"} Optional: written answers with a free AI key
            </Text>
          </Pressable>
          {showCloud && (
            <>
              <Text style={styles.caption}>
                Without a key, StudAura quotes the best matching passage. With a free key from
                one of these services, it writes a short answer instead. Only the 3 most
                relevant passages are sent, the key stays on this phone, and every sentence is
                still checked against your notes.
              </Text>
              <View style={styles.row}>
                {(["gemini", "groq", "openrouter"] as FreeCloudBackend[]).map((b) => (
                  <Pressable
                    key={b}
                    onPress={() => setCloudBackend(b)}
                    style={[styles.chip, cloudBackend === b && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, cloudBackend === b && styles.chipTextActive]}>
                      {b === "gemini" ? "Gemini" : b === "groq" ? "Groq" : "OpenRouter"}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={apiKey}
                onChangeText={setApiKey}
                secureTextEntry
                accessibilityLabel="Free AI key"
                placeholder="Paste your free key here"
                style={styles.input}
              />
            </>
          )}
        </View>

        {statusMsg && (
          <Text accessibilityLiveRegion="polite" style={styles.statusMsg}>
            {statusMsg}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#FAF8F5" },
  container: { padding: 16, gap: 14 },
  header: { gap: 4, paddingBottom: 8, borderBottomWidth: 1, borderColor: "#E5E0D5" },
  title: { fontSize: 26, fontWeight: "700", color: "#18181B" },
  subtitle: { fontSize: 13, fontWeight: "600", color: "#14532D" },
  caption: { fontSize: 13, color: "#6E685F", lineHeight: 18 },
  lead: { fontSize: 15, color: "#3F3A34", lineHeight: 21 },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E0D5",
    padding: 14,
    gap: 10,
  },
  sectionLabel: { fontSize: 14, fontWeight: "700", color: "#27272A" },
  row: { flexDirection: "row", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#D6D0C4",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: { backgroundColor: "#18181B", borderColor: "#18181B" },
  chipText: { fontSize: 13, color: "#18181B" },
  chipTextActive: { color: "#FFFFFF" },
  input: {
    borderWidth: 1,
    borderColor: "#D6D0C4",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: "#FAF8F5",
  },
  primaryBtn: {
    backgroundColor: "#18181B",
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: "center",
  },
  forestBtn: {
    backgroundColor: "#14532D",
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: "center",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  secondaryBtn: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#14532D",
    borderRadius: 6,
    paddingVertical: 8,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#14532D", fontSize: 13, fontWeight: "600" },
  sourceItem: { fontSize: 13, color: "#27272A" },
  resultBox: { borderRadius: 8, padding: 12, gap: 6, borderWidth: 1 },
  verifiedBox: { backgroundColor: "#ECFDF5", borderColor: "#14532D" },
  refusedBox: { backgroundColor: "#FFF1F2", borderColor: "#9F1239" },
  statusPill: { fontSize: 11, fontWeight: "700", color: "#18181B" },
  answerText: { fontSize: 14, color: "#18181B", lineHeight: 20 },
  hitsBox: { gap: 4, paddingTop: 6 },
  hitLine: { fontSize: 12, color: "#57534E" },
  statusMsg: { fontSize: 12, color: "#14532D", textAlign: "center" },
});
