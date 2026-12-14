import { useState } from "react";
import { Stack, useRouter } from "expo-router";
import { Action, BrandMark, useReducedMotion, useTheme } from "../../src/ui";
import { ReaderDrawer } from "../../src/readerDrawer";
import { useCopy } from "../../src/session";

export default function ReaderRoutes() {
  const router = useRouter();
  const t = useCopy();
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [drawer, setDrawer] = useState(false);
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
        <Stack.Screen
          name="chat"
          options={{
            headerTitleAlign: "center",
            headerTitle: () => <BrandMark size={36} />,
            headerLeft: () => (
              <Action
                quiet
                borderless
                label={t("Menu", "मेनू")}
                onPress={() => setDrawer(true)}
              />
            ),
            headerRight: () => (
              <Action
                quiet
                borderless
                label={t("New chat", "नई चैट")}
                onPress={() =>
                  router.setParams({ id: "", fresh: String(Date.now()) })
                }
              />
            ),
          }}
        />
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
      </Stack>
      {drawer && (
        <ReaderDrawer reduced={reduced} dismiss={() => setDrawer(false)} />
      )}
    </>
  );
}
