import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { detectDeviceTier, TIER_3_MIN_RAM_BYTES, type DeviceProfile } from "@/core/deviceTier";
import { exportAnkiCards } from "@/export/anki";
import {
  cancelDownload,
  deleteModel,
  downloadModel,
  formatBytes,
  isModelDownloaded,
  PHONE_MODEL,
} from "@/generation/localModel";
import { FreeCloudProvider, type FreeCloudBackend } from "@/generation/providers/freeCloudProvider";
import { BACKEND_LABELS, DEFAULT_SETTINGS, loadSettings, saveSettings, type AiSettings, type AnswerMode } from "@/settings/aiSettings";
import { openLibrary } from "@/storage/library";
import { Badge, Button, Card, Chip, Hero, Notice, ProgressBar, Screen, SectionTitle, tap, type IconName } from "@/ui/kit";
import { colors, radius, type } from "@/ui/theme";

const MODES: { id: AnswerMode; title: string; text: string; icon: IconName }[] = [
  { id: "offline", title: "Notes only", text: "Shows the exact sentences from your notes. Instant, offline, nothing to set up.", icon: "document-text" },
  { id: "phone", title: "On-phone AI", text: "Writes answers in plain words on your phone. Works offline after a one-time download.", icon: "phone-portrait" },
  { id: "cloud", title: "Free cloud AI", text: "Uses your own free Gemini, Groq or OpenRouter key. Needs internet.", icon: "cloud" },
];

export default function SettingsScreen() {
  const [s, setS] = useState<AiSettings>(DEFAULT_SETTINGS);
  const [profile, setProfile] = useState<DeviceProfile | null>(null);
  const [modelReady, setModelReady] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [keyMsg, setKeyMsg] = useState<{ text: string; tone: "green" | "red" | "blue" } | null>(null);
  const [testing, setTesting] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "green" | "red" | "blue" } | null>(null);
  const keyDraft = useRef("");

  useFocusEffect(
    useCallback(() => {
      void loadSettings().then((v) => {
        setS(v);
        keyDraft.current = v.apiKey;
      });
      void detectDeviceTier({ isOnline: true }).then(setProfile);
      void isModelDownloaded().then(setModelReady).catch(() => setModelReady(false));
    }, []),
  );

  async function update(next: Partial<AiSettings>) {
    const merged = { ...s, ...next };
    setS(merged);
    await saveSettings(merged);
  }

  const bigEnough = (profile?.totalMemoryBytes ?? 0) >= TIER_3_MIN_RAM_BYTES;

  async function testKey() {
    const key = s.apiKey.trim();
    if (!key) {
      setKeyMsg({ text: "Paste a key first.", tone: "red" });
      return;
    }
    setTesting(true);
    setKeyMsg({ text: "Checking your key…", tone: "blue" });
    try {
      const model = await new FreeCloudProvider({ backend: s.backend, apiKey: key }).resolveModel();
      await saveSettings({ ...s, apiKey: key });
      setKeyMsg({ text: `Key works. StudAura will use ${model}. Saved securely on this phone.`, tone: "green" });
    } catch (err) {
      setKeyMsg({ text: err instanceof Error ? err.message : "That key didn't work.", tone: "red" });
    } finally {
      setTesting(false);
    }
  }

  async function startDownload() {
    setMsg(null);
    setProgress(0);
    try {
      await downloadModel(setProgress);
      setModelReady(true);
      setMsg({ text: "Download finished. Answers can now be written on your phone, even offline.", tone: "green" });
      if (s.mode !== "phone") await update({ mode: "phone" });
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : "The download stopped.", tone: "red" });
    } finally {
      setProgress(null);
    }
  }

  async function exportCards() {
    setMsg(null);
    try {
      const { store } = await openLibrary();
      const cards = await store.listCards();
      if (cards.length === 0) {
        setMsg({ text: "There are no flashcards to export yet.", tone: "blue" });
        return;
      }
      await exportAnkiCards(cards);
    } catch {
      setMsg({ text: "Exporting needs the StudAura app on your phone.", tone: "red" });
    }
  }

  return (
    <Screen header={<Hero title="Settings" subtitle="Choose how answers are written." />}>
      <View style={{ gap: 10 }}>
        {MODES.map((m) => {
          const on = s.mode === m.id;
          return (
            <Pressable
              key={m.id}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              onPress={() => {
                tap();
                void update({ mode: m.id });
              }}
            >
              <Card style={[styles.mode, on && styles.modeOn]}>
                <View style={[styles.modeIcon, on && { backgroundColor: colors.amber }]}>
                  <Ionicons name={m.icon} size={20} color={on ? colors.navy : colors.navy2} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modeTitle}>{m.title}</Text>
                  <Text style={styles.modeText}>{m.text}</Text>
                </View>
                <Ionicons name={on ? "radio-button-on" : "radio-button-off"} size={22} color={on ? colors.amberDeep : colors.faint} />
              </Card>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.small}>Whichever you pick, every sentence is checked against your notes before you see it.</Text>

      {s.mode === "phone" && (
        <Card style={{ gap: 12 }}>
          <View style={styles.row}>
            <Text style={styles.cardTitle}>{PHONE_MODEL.name}</Text>
            {modelReady ? <Badge label="READY" /> : <Badge label={formatBytes(PHONE_MODEL.sizeBytes)} tone="blue" />}
          </View>
          <Text style={styles.small}>
            A small AI model that runs on your phone's chip. Your notes never leave the phone. Download it once over Wi-Fi.
          </Text>
          {!bigEnough && profile && (
            <Notice
              tone="amber"
              text={`This phone has about ${profile.totalMemoryGB ?? "?"} GB of memory. The on-phone AI needs a 6 GB phone (iPhone 15 Pro and newer, or iPhone 15/16 Plus). Notes-only answers still work.`}
            />
          )}
          {progress !== null ? (
            <View style={{ gap: 8 }}>
              <ProgressBar value={progress} />
              <Text style={styles.small}>
                {Math.round(progress * 100)}% of {formatBytes(PHONE_MODEL.sizeBytes)}. Keep StudAura open.
              </Text>
              <Button label="Cancel" tone="ghost" onPress={() => void cancelDownload()} />
            </View>
          ) : modelReady ? (
            <Button
              label="Remove download"
              icon="trash"
              tone="danger"
              onPress={() =>
                void deleteModel().then(() => {
                  setModelReady(false);
                  setMsg({ text: `Removed. ${formatBytes(PHONE_MODEL.sizeBytes)} freed.`, tone: "blue" });
                })
              }
            />
          ) : (
            <Button label={`Download (${formatBytes(PHONE_MODEL.sizeBytes)})`} icon="download" disabled={!bigEnough} onPress={() => void startDownload()} />
          )}
        </Card>
      )}

      {s.mode === "cloud" && (
        <Card style={{ gap: 12 }}>
          <Text style={styles.cardTitle}>Your free AI key</Text>
          <View style={styles.chips}>
            {(Object.keys(BACKEND_LABELS) as FreeCloudBackend[]).map((b) => (
              <Chip
                key={b}
                label={BACKEND_LABELS[b].name}
                active={s.backend === b}
                onPress={() => {
                  setKeyMsg(null);
                  void update({ backend: b });
                }}
              />
            ))}
          </View>
          <TextInput
            value={s.apiKey}
            onChangeText={(t) => setS((v) => ({ ...v, apiKey: t }))}
            onEndEditing={() => void saveSettings(s)}
            placeholder={`Paste your ${BACKEND_LABELS[s.backend].name} key`}
            placeholderTextColor={colors.faint}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={styles.input}
            accessibilityLabel="API key"
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button label="Test key" icon="checkmark-done" busy={testing} onPress={() => void testKey()} style={{ flex: 1 }} />
            <Button
              label="Get a key"
              icon="open-outline"
              tone="ghost"
              onPress={() => void Linking.openURL(BACKEND_LABELS[s.backend].keyUrl)}
              style={{ flex: 1 }}
            />
          </View>
          {keyMsg && <Notice text={keyMsg.text} tone={keyMsg.tone} />}
          <Text style={styles.small}>Only the 3 passages that match your question are sent, never your whole library.</Text>
        </Card>
      )}

      {msg && <Notice text={msg.text} tone={msg.tone} />}

      <SectionTitle>Flashcards</SectionTitle>
      <Card style={{ gap: 10 }}>
        <Text style={styles.small}>Export every card, with its source page, to use in Anki.</Text>
        <Button label="Export to Anki" icon="share-outline" tone="ghost" onPress={() => void exportCards()} />
      </Card>

      <SectionTitle>This phone</SectionTitle>
      <Card style={{ gap: 6 }}>
        <Text style={styles.small}>Memory: {profile?.totalMemoryGB ? `${profile.totalMemoryGB} GB` : "unknown"}</Text>
        <Text style={styles.small}>Notes and cards are saved only on this phone.</Text>
        <Text style={[styles.small, { color: colors.faint }]}>StudAura 0.2</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  mode: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderWidth: 2, borderColor: "transparent" },
  modeOn: { borderColor: colors.amber },
  modeIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.blueSoft, alignItems: "center", justifyContent: "center" },
  modeTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  modeText: { ...type.small, color: colors.muted, fontSize: 13, marginTop: 2 },
  small: { ...type.small, color: colors.muted },
  cardTitle: { ...type.heading, fontSize: 16, color: colors.ink },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
});
