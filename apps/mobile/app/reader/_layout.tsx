import { Stack, useRouter } from "expo-router";
import { Action, BrandMark, useTheme } from "../../src/ui";
import { useCopy } from "../../src/session";

export default function ReaderRoutes() {
  const router = useRouter();
  const t = useCopy();
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        title: "ATHARV-MITRA",
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.text,
        headerTitleStyle: { fontSize: 16 },
        headerBackButtonDisplayMode: "minimal",
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen
        name="chat"
        options={{
          headerTitle: () => <BrandMark size={36} />,
          headerRight: () => (
            <Action
              quiet
              label={t("Menu", "मेनू")}
              onPress={() => router.push("/reader/workspace")}
            />
          ),
        }}
      />
      <Stack.Screen
        name="workspace"
        options={{ title: t("Workspace", "कार्यस्थल"), presentation: "modal" }}
      />
    </Stack>
  );
}
