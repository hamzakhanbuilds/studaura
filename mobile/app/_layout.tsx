import { Stack } from "expo-router";

export default function RootLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#FAF8F5" },
        headerTintColor: "#18181B",
        headerTitleStyle: { fontWeight: "600" },
        contentStyle: { backgroundColor: "#FAF8F5" },
      }}
    >
      <Stack.Screen name="index" options={{ title: "StudAura Mobile" }} />
    </Stack>
  );
}
