import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import { Platform } from "react-native";
import type { IconName } from "@/ui/kit";
import { colors } from "@/ui/theme";

const TABS: { name: string; title: string; icon: IconName; iconOn: IconName }[] = [
  { name: "index", title: "Home", icon: "home-outline", iconOn: "home" },
  { name: "library", title: "Notes", icon: "albums-outline", iconOn: "albums" },
  { name: "ask", title: "Ask", icon: "sparkles-outline", iconOn: "sparkles" },
  { name: "review", title: "Review", icon: "layers-outline", iconOn: "layers" },
  { name: "settings", title: "Settings", icon: "settings-outline", iconOn: "settings" },
];

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.navy2,
        tabBarInactiveTintColor: colors.faint,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarStyle: {
          position: "absolute",
          backgroundColor: "rgba(255,255,255,0.97)",
          borderTopColor: colors.line,
          height: Platform.OS === "ios" ? 86 : 66,
          paddingTop: 6,
        },
      }}
    >
      {TABS.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarIcon: ({ focused, color, size }) => (
              <Ionicons name={focused ? t.iconOn : t.icon} size={size} color={t.name === "ask" && focused ? colors.amberDeep : color} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
