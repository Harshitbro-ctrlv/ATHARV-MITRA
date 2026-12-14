import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SessionProvider, useSession } from "../src/session";
import { ThemeProvider, useTheme, Page, Loading } from "../src/ui";

function Navigation() {
  const { profile, loading } = useSession();
  const { colors, dark } = useTheme();

  if (loading) {
    return (
      <Page title="" centered>
        <Loading />
      </Page>
    );
  }

  return (
    <>
      <StatusBar style={dark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          headerShadowVisible: false,
          headerTitleStyle: { fontSize: 16, fontWeight: "600" },
          title: "ATHARV-MITRA",
          headerBackButtonDisplayMode: "minimal",
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={!profile}>
          <Stack.Screen name="index" options={{ headerShown: false }} />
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
