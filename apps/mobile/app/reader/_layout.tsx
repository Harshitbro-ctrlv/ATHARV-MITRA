import { Stack } from "expo-router";
import { useTheme } from "../../src/ui";
export default function ReaderRoutes() {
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
    />
  );
}
