import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { DocumentChunk, SourceRecord } from "@/ingestion/models";
import { openLibrary } from "@/storage/library";
import { Button, Card } from "@/ui/kit";
import { colors, type } from "@/ui/theme";

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export default function NoteScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [source, setSource] = useState<SourceRecord | null>(null);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);

  useEffect(() => {
    void (async () => {
      const { store } = await openLibrary();
      setSource((await store.listSources()).find((s) => s.source_id === id) ?? null);
      setChunks(await store.getSourceChunks(id));
    })();
  }, [id]);

  async function remove() {
    const { store } = await openLibrary();
    await store.deleteSource(id);
    goBack();
  }

  function confirmRemove() {
    const msg = `Delete "${source?.file_name}" from StudAura? Saved flashcards stay.`;
    if (Platform.OS === "web") {
      if (globalThis.confirm?.(msg)) void remove();
      return;
    }
    Alert.alert("Delete note?", msg, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove() },
    ]);
  }

  const pages = [...new Set(chunks.map((c) => c.page_number))];

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.top, { paddingTop: insets.top + 10 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => goBack()} style={styles.back}>
          <Ionicons name="chevron-back" size={22} color={colors.ink} />
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {source?.file_name ?? "Note"}
        </Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: insets.bottom + 40 }}>
        <Text style={styles.meta}>
          {pages.length} page{pages.length === 1 ? "" : "s"} · {chunks.length} passages
        </Text>
        <Button
          label="Ask about this note"
          icon="sparkles"
          tone="amber"
          onPress={() => router.push("/ask")}
        />
        {pages.map((p) => (
          <Card key={p} style={{ gap: 10 }}>
            <View style={styles.pageTag}>
              <Text style={styles.pageTagText}>PAGE {p}</Text>
            </View>
            {chunks
              .filter((c) => c.page_number === p)
              .map((c) => (
                <Text key={c.chunk_id} style={styles.body} selectable>
                  {c.text}
                </Text>
              ))}
          </Card>
        ))}
        <Button label="Delete this note" icon="trash" tone="danger" onPress={confirmRemove} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingBottom: 8 },
  back: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  title: { ...type.heading, color: colors.ink, flex: 1, textAlign: "center" },
  meta: { fontSize: 13, color: colors.muted, textAlign: "center" },
  pageTag: { alignSelf: "flex-start", backgroundColor: colors.navy2, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3 },
  pageTagText: { color: "#fff", fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
  body: { ...type.body, color: colors.ink },
});
