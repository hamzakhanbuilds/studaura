import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addFile, addScannedPages, defaultTitle } from "@/ingestion/addNotes";
import { buildSampleNotes } from "@/samples/photosynthesis";
import { openLibrary } from "@/storage/library";
import { Button, Card, Notice, tap } from "@/ui/kit";
import { colors, radius, type } from "@/ui/theme";

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [pages, setPages] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: "red" | "green" | "blue" } | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (mode === "file" && !started.current) {
      started.current = true;
      void pickFiles();
    }
  }, [mode]);

  async function takePhoto() {
    setMsg(null);
    try {
      const ImagePicker = await import("expo-image-picker");
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setMsg({ text: "StudAura needs the camera to scan notes. You can allow it in the iPhone Settings app.", tone: "red" });
        return;
      }
      const shot = await ImagePicker.launchCameraAsync({ quality: 0.9 });
      if (!shot.canceled && shot.assets[0]) setPages((p) => [...p, shot.assets[0].uri]);
    } catch {
      setMsg({ text: "The camera isn't available here. Use 'Choose photos' instead.", tone: "red" });
    }
  }

  async function choosePhotos() {
    setMsg(null);
    try {
      const ImagePicker = await import("expo-image-picker");
      const pick = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        orderedSelection: true,
        quality: 0.9,
      });
      if (!pick.canceled) setPages((p) => [...p, ...pick.assets.map((a) => a.uri)]);
    } catch {
      setMsg({ text: "Photos couldn't be opened.", tone: "red" });
    }
  }

  async function pickFiles() {
    setMsg(null);
    try {
      const DocumentPicker = await import("expo-document-picker");
      const res = await DocumentPicker.getDocumentAsync({
        type: ["text/plain", "text/markdown", "text/*", "image/*", "application/pdf"],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled) return;
      setBusy(true);
      const notes: string[] = [];
      let ok = 0;
      for (const f of res.assets) {
        try {
          const r = await addFile({ uri: f.uri, name: f.name, mimeType: f.mimeType, size: f.size });
          if (r.source) ok += 1;
          notes.push(r.message);
        } catch {
          notes.push(`"${f.name}" couldn't be read. On the web preview, photos can't be read; text files can.`);
        }
      }
      setBusy(false);
      setMsg({ text: notes.join("\n"), tone: ok ? "green" : "red" });
      if (ok && res.assets.length === ok) setTimeout(() => goBack(), 1100);
    } catch {
      setBusy(false);
      setMsg({ text: "Files couldn't be opened.", tone: "red" });
    }
  }

  async function save() {
    if (pages.length === 0) return;
    setBusy(true);
    setMsg({ text: `Reading ${pages.length} page${pages.length === 1 ? "" : "s"} on your phone…`, tone: "blue" });
    try {
      const r = await addScannedPages(pages, title || defaultTitle("Scan"));
      setBusy(false);
      setMsg({ text: r.message, tone: r.source ? "green" : "red" });
      if (r.source) setTimeout(() => goBack(), 1100);
    } catch {
      setBusy(false);
      setMsg({
        text: "Reading text needs the StudAura app on your phone. In the browser preview, try the sample notes.",
        tone: "red",
      });
    }
  }

  async function addSample() {
    const { source, chunks } = buildSampleNotes();
    const { store } = await openLibrary();
    await store.indexSourceAndChunks(source, chunks);
    setMsg({ text: "Sample biology notes added. Try asking 'What are stomata?'", tone: "green" });
    setTimeout(() => goBack(), 1100);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => goBack()} style={styles.close}>
          <Ionicons name="close" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.topTitle}>Add notes</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: insets.bottom + 40 }}>
        <Card style={{ gap: 12 }}>
          <Text style={styles.label}>NAME</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Biology chapter 3"
            placeholderTextColor={colors.faint}
            style={styles.input}
            accessibilityLabel="Name for these notes"
          />
          <Text style={styles.label}>PAGES ({pages.length})</Text>
          {pages.length === 0 ? (
            <Text style={styles.hint}>Each photo becomes one page, so answers can point to the exact page.</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {pages.map((uri, i) => (
                <View key={uri + i} style={styles.thumbWrap}>
                  <Image source={{ uri }} style={styles.thumb} />
                  <View style={styles.pageNo}>
                    <Text style={styles.pageNoText}>{i + 1}</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove page ${i + 1}`}
                    onPress={() => {
                      tap();
                      setPages((p) => p.filter((_, j) => j !== i));
                    }}
                    style={styles.remove}
                  >
                    <Ionicons name="close" size={14} color="#fff" />
                  </Pressable>
                </View>
              ))}
            </ScrollView>
          )}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button label={pages.length ? "Add page" : "Camera"} icon="camera" tone="soft" onPress={takePhoto} style={{ flex: 1 }} />
            <Button label="Photos" icon="images" tone="ghost" onPress={choosePhotos} style={{ flex: 1 }} />
          </View>
          <Button
            label={pages.length ? `Save ${pages.length} page${pages.length === 1 ? "" : "s"}` : "Save"}
            icon="checkmark-circle"
            tone="amber"
            busy={busy}
            disabled={pages.length === 0}
            onPress={save}
          />
        </Card>

        {msg && <Notice text={msg.text} tone={msg.tone} />}

        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Ionicons name="document-attach" size={22} color={colors.violet} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Import from Files</Text>
              <Text style={styles.hint}>Text (.txt, .md) and photos from iCloud Drive or other apps.</Text>
            </View>
          </View>
          <Button label="Choose a file" icon="folder-open" tone="ghost" busy={busy} onPress={pickFiles} />
        </Card>

        <Pressable accessibilityRole="button" onPress={addSample} style={styles.sample}>
          <Ionicons name="flask" size={16} color={colors.blue} />
          <Text style={styles.sampleText}>No notes handy? Add sample biology notes</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 16, paddingBottom: 8 },
  close: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  topTitle: { ...type.heading, color: colors.ink },
  label: { ...type.tiny, color: colors.muted },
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
  hint: { ...type.small, color: colors.muted },
  thumbWrap: { width: 92, height: 124, borderRadius: 14, overflow: "hidden", backgroundColor: colors.line },
  thumb: { width: "100%", height: "100%" },
  pageNo: { position: "absolute", left: 6, bottom: 6, backgroundColor: colors.navy, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  pageNoText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  remove: { position: "absolute", right: 6, top: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: "rgba(11,22,48,0.75)", alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  sample: { flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center", padding: 10 },
  sampleText: { color: colors.blue, fontWeight: "700", fontSize: 14 },
});
