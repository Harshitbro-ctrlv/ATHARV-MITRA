import { Stack } from "expo-router";
import { useReducedMotion, useTheme } from "../../src/ui";
import { useCopy } from "../../src/session";

export default function ReaderRoutes() {
  const t = useCopy();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  return (
    <>
      <Stack
        screenOptions={{
          title: "ATHARV-MITRA",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerTitleStyle: { fontSize: 16 },
          headerBackButtonDisplayMode: "minimal",
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
          animation: reduced ? "none" : "fade_from_bottom",
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="chat" options={{ headerShown: false }} />
        <Stack.Screen
          name="history"
          options={{ title: t("History", "इतिहास") }}
        />
        <Stack.Screen
          name="library"
          options={{ title: t("Library", "पुस्तकालय") }}
        />
        <Stack.Screen name="image" options={{ title: t("Image", "चित्र") }} />
        <Stack.Screen
          name="settings"
          options={{ title: t("Settings", "सेटिंग") }}
        />
        <Stack.Screen
          name="workspace"
          options={{ title: t("Workspace", "कार्यस्थल"), presentation: "modal" }}
        />
      </Stack>
    </>
  );
}
