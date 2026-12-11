import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RollingNumber, Starfield, Tilt } from "./motion";
import { colors, radius, shadow, type } from "./theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function tap() {
  if (Platform.OS === "web") return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Haptics = require("expo-haptics") as typeof import("expo-haptics");
    void Haptics.selectionAsync();
  } catch {
    // Haptics are a nicety.
  }
}

/** A scrolling page with the brand background and room for the tab bar. */
export function Screen({ children, header }: { children: ReactNode; header?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}
        keyboardShouldPersistTaps="handled"
      >
        {header}
        <View style={{ paddingHorizontal: 18, gap: 16, marginTop: header ? -28 : insets.top + 12 }}>
          {children}
        </View>
      </ScrollView>
    </View>
  );
}

/** The navy banner at the top of each tab. */
export function Hero({
  title,
  subtitle,
  right,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <LinearGradient
      colors={[colors.navy2, colors.navy]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[styles.hero, { paddingTop: insets.top + 18 }]}
    >
      <View style={styles.heroGlow} />
      <Starfield />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heroTitle}>{title}</Text>
          {subtitle ? <Text style={styles.heroSub}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </LinearGradient>
  );
}

export function Logo({ size = 44 }: { size?: number }) {
  return (
    <Image
      source={require("../../assets/brand/icon.png")}
      style={{ width: size, height: size, borderRadius: size * 0.26 }}
      accessibilityLabel="StudAura"
    />
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function SectionTitle({ children, action }: { children: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.section}>{children}</Text>
      {action}
    </View>
  );
}

type Tone = "primary" | "amber" | "ghost" | "danger" | "soft";

export function Button({
  label,
  icon,
  onPress,
  tone = "primary",
  busy,
  disabled,
  style,
}: {
  label: string;
  icon?: IconName;
  onPress: () => void;
  tone?: Tone;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = TONES[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: t.bg, borderColor: t.border, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        pressed && { transform: [{ scale: 0.985 }] },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={t.fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={19} color={t.fg} /> : null}
          <Text style={[styles.btnText, { color: t.fg }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const TONES: Record<Tone, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.navy2, fg: "#fff", border: colors.navy2 },
  amber: { bg: colors.amber, fg: colors.navy, border: colors.amber },
  ghost: { bg: colors.surface, fg: colors.navy2, border: colors.line },
  danger: { bg: colors.redSoft, fg: colors.red, border: colors.redSoft },
  soft: { bg: colors.blueSoft, fg: colors.navy2, border: colors.blueSoft },
};

/** A big tappable tile with an icon, used for the main actions. */
export function ActionTile({
  icon,
  label,
  hint,
  tint,
  onPress,
}: {
  icon: IconName;
  label: string;
  hint: string;
  tint: { fg: string; bg: string };
  onPress: () => void;
}) {
  return (
    <Tilt
      accessibilityLabel={`${label}. ${hint}`}
      onPress={() => {
        tap();
        onPress();
      }}
      style={styles.tileWrap}
    >
      <View style={styles.tile}>
        <View style={[styles.tileIcon, { backgroundColor: tint.bg }]}>
          <Ionicons name={icon} size={22} color={tint.fg} />
        </View>
        <Text style={styles.tileLabel}>{label}</Text>
        <Text style={styles.tileHint}>{hint}</Text>
      </View>
    </Tilt>
  );
}

export function Stat({ value, label, icon }: { value: string | number; label: string; icon: IconName }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={colors.amber} />
      {typeof value === "number" ? (
        <View style={{ marginTop: 4 }}>
          <RollingNumber value={value} style={styles.statDigit} height={28} />
        </View>
      ) : (
        <Text style={styles.statValue}>{value}</Text>
      )}
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function Chip({
  label,
  active,
  onPress,
  icon,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={[styles.chip, active && styles.chipOn]}
    >
      {icon ? <Ionicons name={icon} size={14} color={active ? "#fff" : colors.navy2} /> : null}
      <Text style={[styles.chipText, active && { color: "#fff" }]}>{label}</Text>
    </Pressable>
  );
}

export function Badge({ label, tone = "green" }: { label: string; tone?: "green" | "amber" | "red" | "blue" }) {
  const map = {
    green: [colors.greenSoft, colors.green],
    amber: [colors.amberSoft, colors.amberDeep],
    red: [colors.redSoft, colors.red],
    blue: [colors.blueSoft, colors.blue],
  } as const;
  const [bg, fg] = map[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

export function Notice({ text, tone = "blue" }: { text: string; tone?: "blue" | "red" | "amber" | "green" }) {
  const map = {
    blue: [colors.blueSoft, colors.navy2, "information-circle"],
    red: [colors.redSoft, colors.red, "alert-circle"],
    amber: [colors.amberSoft, colors.amberDeep, "warning"],
    green: [colors.greenSoft, colors.green, "checkmark-circle"],
  } as const;
  const [bg, fg, icon] = map[tone];
  return (
    <View style={[styles.notice, { backgroundColor: bg }]} accessibilityRole="alert">
      <Ionicons name={icon} size={18} color={fg} />
      <Text style={[styles.noticeText, { color: fg }]}>{text}</Text>
    </View>
  );
}

export function EmptyState({ icon, title, text, children }: { icon: IconName; title: string; text: string; children?: ReactNode }) {
  return (
    <Card style={{ alignItems: "center", paddingVertical: 30, gap: 10 }}>
      <View style={[styles.tileIcon, { width: 58, height: 58, borderRadius: 20, backgroundColor: colors.amberSoft }]}>
        <Ionicons name={icon} size={28} color={colors.amberDeep} />
      </View>
      <Text style={[type.heading, { color: colors.ink, textAlign: "center" }]}>{title}</Text>
      <Text style={[type.small, { color: colors.muted, textAlign: "center", maxWidth: 300 }]}>{text}</Text>
      {children}
    </Card>
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${Math.max(2, Math.min(100, value * 100))}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    paddingHorizontal: 20,
    paddingBottom: 52,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
    overflow: "hidden",
    gap: 18,
  },
  heroGlow: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    right: -80,
    top: -90,
    backgroundColor: "#2B4F88",
    opacity: 0.45,
  },
  heroTitle: { ...type.title, color: "#fff" },
  heroSub: { ...type.small, color: "#B8C4DC", marginTop: 4 },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: 18, ...shadow },
  sectionRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  section: { ...type.heading, color: colors.ink },
  btn: {
    minHeight: 52,
    borderRadius: radius.md,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 18,
  },
  btnText: { fontSize: 16, fontWeight: "700" },
  tileWrap: { flexBasis: "47%", flexGrow: 1 },
  tile: {
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    gap: 4,
    ...shadow,
  },
  tileIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  tileLabel: { fontSize: 16, fontWeight: "700", color: colors.ink },
  tileHint: { ...type.small, color: colors.muted, fontSize: 13 },
  stat: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderColor: "rgba(255,255,255,0.12)",
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 2,
  },
  statValue: { fontSize: 22, fontWeight: "800", color: "#fff", marginTop: 4 },
  statDigit: { fontSize: 22, fontWeight: "800", color: "#fff" },
  statLabel: { fontSize: 12, color: "#B8C4DC", fontWeight: "600" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipOn: { backgroundColor: colors.navy2, borderColor: colors.navy2 },
  chipText: { fontSize: 14, fontWeight: "600", color: colors.navy2 },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4, alignSelf: "flex-start" },
  badgeText: { ...type.tiny },
  notice: { flexDirection: "row", gap: 10, padding: 14, borderRadius: radius.md, alignItems: "flex-start" },
  noticeText: { ...type.small, flex: 1, fontWeight: "500" },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.line, overflow: "hidden" },
  fill: { height: 8, borderRadius: 4, backgroundColor: colors.amber },
});
