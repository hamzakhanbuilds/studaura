import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  ActionTile,
  Button,
  Card,
  EmptyState,
  Hero,
  Logo,
  SectionTitle,
  Screen,
  Stat,
} from "@/ui/kit";
import { colors, type } from "@/ui/theme";
import { GlowBorder, Reveal } from "@/ui/motion";
import { useStudy } from "@/ui/useStudy";

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function timeAgo(iso: string) {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export default function HomeScreen() {
  const { sources, cards, due, pages, persistent } = useStudy();
  const learned = cards.filter(
    (c) => c.memory && c.memory.stability >= 7,
  ).length;

  return (
    <Screen
      header={
        <Hero
          title={greeting()}
          subtitle="Study from your own notes. Every answer shows its page."
          right={<Logo />}
        >
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Stat icon="document-text" value={sources.length} label="Notes" />
            <Stat icon="layers" value={due.length} label="Due today" />
            <Stat icon="trophy" value={learned} label="Mastered" />
          </View>
        </Hero>
      }
    >
      {due.length > 0 && (
        <Reveal>
          <GlowBorder>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push("/review")}
              style={({ pressed }) => [
                styles.dueCard,
                pressed && { opacity: 0.9 },
              ]}
            >
              <View style={styles.dueIcon}>
                <Ionicons name="flash" size={22} color={colors.navy} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.dueTitle}>
                  {due.length} card{due.length === 1 ? "" : "s"} ready to review
                </Text>
                <Text style={styles.dueText}>
                  About {Math.max(1, Math.round(due.length * 0.25))} min. Keep
                  your memory fresh.
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={22} color={colors.navy} />
            </Pressable>
          </GlowBorder>
        </Reveal>
      )}

      <Reveal index={1} style={styles.grid}>
        <ActionTile
          icon="camera"
          label="Scan pages"
          hint="Photograph your notes or a book"
          tint={{ fg: colors.blue, bg: colors.blueSoft }}
          onPress={() => router.push("/scan")}
        />
        <ActionTile
          icon="cloud-upload"
          label="Import file"
          hint="Photos, .txt or .md notes"
          tint={{ fg: colors.violet, bg: colors.violetSoft }}
          onPress={() =>
            router.push({ pathname: "/scan", params: { mode: "file" } })
          }
        />
        <ActionTile
          icon="sparkles"
          label="Ask a question"
          hint="Answers from your notes, with pages"
          tint={{ fg: colors.amberDeep, bg: colors.amberSoft }}
          onPress={() => router.push("/ask")}
        />
        <ActionTile
          icon="layers"
          label="Flashcards"
          hint={
            cards.length ? `${cards.length} saved` : "Save answers as cards"
          }
          tint={{ fg: colors.green, bg: colors.greenSoft }}
          onPress={() => router.push("/review")}
        />
      </Reveal>

      <SectionTitle
        action={
          sources.length > 0 ? (
            <Pressable
              onPress={() => router.push("/library")}
              accessibilityRole="button"
            >
              <Text style={styles.link}>See all</Text>
            </Pressable>
          ) : undefined
        }
      >
        Recent notes
      </SectionTitle>

      {sources.length === 0 ? (
        <EmptyState
          icon="book"
          title="Add your first notes"
          text="Scan a page from your notebook or textbook. StudAura reads it on your phone, then answers your questions from it."
        >
          <Button
            label="Scan a page"
            icon="camera"
            onPress={() => router.push("/scan")}
            style={{ alignSelf: "stretch", marginTop: 6 }}
          />
        </EmptyState>
      ) : (
        <Card style={{ paddingVertical: 6 }}>
          {sources.slice(0, 4).map((s, i) => (
            <Pressable
              key={s.source_id}
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/note/[id]",
                  params: { id: s.source_id },
                })
              }
              style={[styles.row, i > 0 && styles.rowLine]}
            >
              <View style={styles.rowIcon}>
                <Ionicons
                  name={s.file_type === "ocr" ? "camera" : "document-text"}
                  size={18}
                  color={colors.navy2}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {s.file_name}
                </Text>
                <Text style={styles.rowMeta}>
                  {s.chunk_count} passages · {timeAgo(s.created_at)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.faint} />
            </Pressable>
          ))}
        </Card>
      )}

      <Reveal index={3}>
        <Card style={styles.trust}>
          <Ionicons name="shield-checkmark" size={22} color={colors.green} />
          <View style={{ flex: 1 }}>
            <Text style={styles.trustTitle}>Answers you can trust</Text>
            <Text style={styles.trustText}>
              StudAura checks every sentence against your notes and shows the
              page. If your notes don't cover it, it says so instead of
              guessing.
            </Text>
          </View>
        </Card>
      </Reveal>

      {!persistent && (
        <Text style={styles.preview}>
          Browser preview: notes are kept only until you close this page.
        </Text>
      )}
      <Text style={styles.preview}>
        {pages} passages indexed on this device
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  dueCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: colors.amber,
    borderRadius: 22,
    padding: 16,
  },
  dueIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  dueTitle: { fontSize: 16, fontWeight: "800", color: colors.navy },
  dueText: { fontSize: 13, color: colors.navy2, marginTop: 2 },
  link: { color: colors.blue, fontWeight: "700", fontSize: 14 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 15, fontWeight: "700", color: colors.ink },
  rowMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  trust: { flexDirection: "row", gap: 12, alignItems: "flex-start" },
  trustTitle: { ...type.heading, fontSize: 16, color: colors.ink },
  trustText: { ...type.small, color: colors.muted, marginTop: 4 },
  preview: { textAlign: "center", fontSize: 12, color: colors.faint },
});
