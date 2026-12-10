import { useEffect, useState } from "react";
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
import { exportAnkiCards } from "@/export/anki";
import { buildOfflineDraft } from "@/generation/offlineDraft";
import {
  FreeCloudProvider,
  type FreeCloudBackend,
} from "@/generation/providers/freeCloudProvider";
import type { RetrievedChunk, SourceRecord } from "@/ingestion/models";
import { extractChunksFromImage } from "@/ingestion/ocr";
import { MobileSqliteStore } from "@/storage/sqliteStore";
import {
  CitationVerifier,
  type VerificationResult,
} from "@/verification/verifier";

const store = new MobileSqliteStore();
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

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const detected = await detectDeviceTier({ isOnline: true });
      if (active) setProfile(detected);
      try {
        await store.init();
        const existing = await store.listSources();
        if (active) setSources(existing);
      } catch {
        // Web/test environments without native expo-sqlite still render cleanly.
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, []);

  async function handleCameraScan() {
    setStatusMsg(null);
    try {
      const ImagePicker = await import("expo-image-picker");
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setStatusMsg("Camera permission denied.");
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
      setStatusMsg(`Indexed ${chunks.length} OCR lines from ${fileName}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Camera OCR failed.");
    }
  }

  async function handleSearchAndVerify() {
    const trimmed = query.trim();
    if (!trimmed) return;
    setStatusMsg(null);

    let retrieved: RetrievedChunk[];
    try {
      retrieved = await store.searchBM25(trimmed, { topK: 5 });
    } catch (err) {
      setHits([]);
      setVerification(null);
      setStatusMsg(
        err instanceof Error
          ? `Offline library unavailable: ${err.message}`
          : "Offline library unavailable.",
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
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Synthesis failed.");
    }
  }

  async function handleExportAnki() {
    if (!verification || !verification.verified) return;
    const first = Object.values(verification.citations)[0];
    if (!first) return;
    await exportAnkiCards([
      {
        question: query.trim() || "Verified Concept",
        answer: verification.answer,
        fileName: first.file_name,
        pageNumber: first.page_number,
        paragraphIndex: first.paragraph_index,
      },
    ]);
    setStatusMsg("Exported study card to Anki.");
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>StudAura</Text>
          <Text style={styles.subtitle}>
            {profile?.tierLabel ?? "Detecting device capabilities..."}
          </Text>
          {profile?.reason && (
            <Text style={styles.caption}>{profile.reason}</Text>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>
            1. Offline Library ({sources.length} sources)
          </Text>
          <Pressable style={styles.primaryBtn} onPress={() => void handleCameraScan()}>
            <Text style={styles.primaryBtnText}>Scan Notes with Camera OCR</Text>
          </Pressable>
          {sources.map((src) => (
            <Text key={src.source_id} style={styles.sourceItem}>
              • {src.file_name} ({src.chunk_count} spans)
            </Text>
          ))}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>
            2. Tier 2 Free-Cloud Key (Optional — Top-3 Chunks Only)
          </Text>
          <View style={styles.row}>
            {(["gemini", "groq", "openrouter"] as FreeCloudBackend[]).map((b) => (
              <Pressable
                key={b}
                onPress={() => setCloudBackend(b)}
                style={[
                  styles.chip,
                  cloudBackend === b && styles.chipActive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    cloudBackend === b && styles.chipTextActive,
                  ]}
                >
                  {b}
                </Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={apiKey}
            onChangeText={setApiKey}
            secureTextEntry
            placeholder="Paste your free API key (stays on device)"
            style={styles.input}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionLabel}>3. Citation-Verified Query</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Ask a question from your scanned notes..."
            style={styles.input}
          />
          <Pressable
            style={styles.forestBtn}
            onPress={() => void handleSearchAndVerify()}
          >
            <Text style={styles.primaryBtnText}>Search &amp; Verify</Text>
          </Pressable>

          {verification && (
            <View
              style={[
                styles.resultBox,
                verification.verified ? styles.verifiedBox : styles.refusedBox,
              ]}
            >
              <Text style={styles.statusPill}>
                {verification.verified
                  ? "VERIFIED IN SOURCES"
                  : "UNVERIFIED / NOT IN SOURCES"}
              </Text>
              <Text style={styles.answerText}>{verification.answer}</Text>

              {verification.verified && (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => void handleExportAnki()}
                >
                  <Text style={styles.secondaryBtnText}>
                    Export to AnkiDroid
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {hits.length > 0 && (
            <View style={styles.hitsBox}>
              <Text style={styles.caption}>
                Top SQLite FTS5 matches ({hits.length}):
              </Text>
              {hits.slice(0, 3).map((h, i) => (
                <Text key={h.chunk_id} style={styles.hitLine}>
                  [c{i + 1}] {h.file_name} (p.{h.page_number}, ¶{h.paragraph_index})
                </Text>
              ))}
            </View>
          )}
        </View>

        {statusMsg && <Text style={styles.statusMsg}>{statusMsg}</Text>}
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
  caption: { fontSize: 12, color: "#6E685F" },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E5E0D5",
    padding: 14,
    gap: 10,
  },
  sectionLabel: { fontSize: 12, fontWeight: "700", color: "#57534E", textTransform: "uppercase" },
  row: { flexDirection: "row", gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: "#D6D0C4",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: { backgroundColor: "#18181B", borderColor: "#18181B" },
  chipText: { fontSize: 12, color: "#18181B" },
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
