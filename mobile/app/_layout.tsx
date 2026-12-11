import { Stack } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { colors } from "@/ui/theme";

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
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="scan" options={{ presentation: "modal" }} />
        <Stack.Screen name="note/[id]" />
        <Stack.Screen name="+not-found" />
      </Stack>
    </SafeAreaProvider>
  );
}
