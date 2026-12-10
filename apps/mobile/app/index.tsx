import { useState } from "react";
import { View, Text, Button, StyleSheet } from "react-native";
import { getHealth } from "@atharv/contracts";
export default function Library() {
  const [state, setState] = useState(""),
    [busy, setBusy] = useState(false);
  async function check() {
    const base = process.env.EXPO_PUBLIC_API_URL;
    if (!base) {
      setState("Set EXPO_PUBLIC_API_URL to your reachable API address.");
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      await getHealth(base, controller.signal);
      setState("API connected");
    } catch {
      setState("Connection unavailable. Check the API address and try again.");
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  return (
    <View style={styles.page}>
      <Text style={styles.title}>Knowledge library</Text>
      <Text>
        Approved editions and their page references will appear here as the
        collection grows.
      </Text>
      <Button
        title={busy ? "Checking…" : "Check API connection"}
        disabled={busy}
        onPress={check}
      />
      <Text accessibilityLiveRegion="polite">{state}</Text>
    </View>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, padding: 24, gap: 16, backgroundColor: "#FFF9ED" },
  title: { fontSize: 34, color: "#171A3A", fontFamily: "serif" },
});
