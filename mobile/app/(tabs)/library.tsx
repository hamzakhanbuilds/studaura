import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Button, Card, EmptyState, Hero, Screen } from "@/ui/kit";
import { colors, radius } from "@/ui/theme";
import { Reveal } from "@/ui/motion";
import { useStudy } from "@/ui/useStudy";

const ICONS = { ocr: "camera", txt: "document-text", md: "flask" } as const;

export default function LibraryScreen() {
  const { sources, loaded } = useStudy();
  const [filter, setFilter] = useState("");
  const shown = sources.filter((s) =>
    s.file_name.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  return (
    <Screen
      header={
        <Hero
          title="Your notes"
          subtitle={`${sources.length} note${sources.length === 1 ? "" : "s"} on this phone`}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Add notes"
              onPress={() => router.push("/scan")}
              style={styles.add}
            >
              <Ionicons name="add" size={26} color={colors.navy} />
            </Pressable>
          }
        />
      }
    >
      {sources.length > 0 && (
        <View style={styles.search}>
          <Ionicons name="search" size={18} color={colors.faint} />
          <TextInput
            value={filter}
            onChangeText={setFilter}
            placeholder="Find a note"
            placeholderTextColor={colors.faint}
            style={styles.searchInput}
            accessibilityLabel="Find a note by name"
          />
        </View>
      )}

      {loaded && sources.length === 0 && (
        <EmptyState
          icon="albums"
          title="No notes yet"
          text="Scan pages with your camera, pick photos, or import a text file. Everything stays on your phone."
        >
          <View
            style={{
              flexDirection: "row",
              gap: 10,
              alignSelf: "stretch",
              marginTop: 6,
            }}
          >
            <Button
              label="Scan"
              icon="camera"
              onPress={() => router.push("/scan")}
              style={{ flex: 1 }}
            />
            <Button
              label="Import"
              icon="cloud-upload"
              tone="ghost"
              onPress={() =>
                router.push({ pathname: "/scan", params: { mode: "file" } })
              }
              style={{ flex: 1 }}
            />
          </View>
        </EmptyState>
      )}

      {shown.map((s, si) => (
        <Reveal key={s.source_id} index={si}>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/note/[id]",
                params: { id: s.source_id },
              })
            }
            style={({ pressed }) => [
              pressed && { transform: [{ scale: 0.985 }] },
            ]}
          >
            <Card style={styles.item}>
              <View
                style={[
                  styles.icon,
                  s.file_type === "ocr"
                    ? styles.iconScan
                    : s.file_type === "md"
                      ? styles.iconSample
                      : null,
                ]}
              >
                <Ionicons
                  name={ICONS[s.file_type as keyof typeof ICONS] ?? "document"}
                  size={22}
                  color={
                    s.file_type === "ocr"
                      ? colors.blue
                      : s.file_type === "md"
                        ? colors.green
                        : colors.violet
                  }
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.name} numberOfLines={2}>
                  {s.file_name}
                </Text>
                <Text style={styles.meta}>
                  {s.chunk_count} passages ·{" "}
                  {new Date(s.created_at).toLocaleDateString(undefined, {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.faint} />
            </Card>
          </Pressable>
        </Reveal>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  add: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.amber,
    alignItems: "center",
    justifyContent: "center",
  },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: colors.line,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 13,
    fontSize: 16,
    color: colors.ink,
  },
  item: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16 },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.violetSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  iconScan: { backgroundColor: colors.blueSoft },
  iconSample: { backgroundColor: colors.greenSoft },
  name: { fontSize: 16, fontWeight: "700", color: colors.ink },
  meta: { fontSize: 13, color: colors.muted, marginTop: 3 },
});
