import { Stack } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";

function useRegisterServiceWorker() {
  useEffect(() => {
    if (Platform.OS !== "web") return;
    try {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Offline shell caching is a progressive enhancement; ignore failures.
      });
    } catch {
      // Sandboxed frames (embedded previews) throw on serviceWorker access.
    }
  }, []);
}

export default function RootLayout() {
  useRegisterServiceWorker();
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#FAF8F5" },
        headerTintColor: "#18181B",
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: "#FAF8F5" },
      }}
    >
      <Stack.Screen name="index" options={{ title: "StudAura", headerShown: false }} />
      <Stack.Screen name="review" options={{ title: "Review" }} />
      <Stack.Screen name="+not-found" options={{ title: "StudAura", headerShown: false }} />
    </Stack>
  );
}
