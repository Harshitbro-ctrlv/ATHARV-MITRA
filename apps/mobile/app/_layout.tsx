import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SessionProvider, useSession } from "../src/session";
import { ThemeProvider, useTheme, Page, Loading } from "../src/ui";
function Navigation() {
  const { profile, loading } = useSession(),
    { colors, dark } = useTheme();
  if (loading)
    return (
      <Page title="ATHARV-MITRA">
        <Loading />
      </Page>
    );
  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.text,
          headerTitleStyle: { fontSize: 16 },
          title: "ATHARV-MITRA",
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={!profile}>
          <Stack.Screen name="index" />
        </Stack.Protected>
        <Stack.Protected guard={!!profile}>
          <Stack.Screen name="reader" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}
export default function Layout() {
  return (
    <SessionProvider>
      <ThemeProvider>
        <Navigation />
      </ThemeProvider>
    </SessionProvider>
  );
}
