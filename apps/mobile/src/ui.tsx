import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  useColorScheme,
  View,
  type TextInputProps,
} from "react-native";
import * as SecureStore from "expo-secure-store";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCopy } from "./session";

const light = {
  background: "#F7F3E9",
  card: "#FFFCF6",
  text: "#20264B",
  muted: "#625A4E",
  accent: "#855320",
  line: "#D8CFC0",
  action: "#20264B",
  actionText: "#FFF9ED",
  error: "#9B3227",
};
const dark = {
  background: "#171A30",
  card: "#232740",
  text: "#FFF9ED",
  muted: "#D3CAB7",
  accent: "#E9BA72",
  line: "#555567",
  action: "#EACA93",
  actionText: "#171A30",
  error: "#FFB7A9",
};
export type Theme = "system" | "light" | "dark";
const ThemeContext = createContext<{
  colors: typeof light;
  theme: Theme;
  apply: (choice: Theme) => Promise<void>;
  dark: boolean;
}>({
  colors: light,
  theme: "system" as Theme,
  apply: async () => {},
  dark: false,
});
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme(),
    [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    void SecureStore.getItemAsync("atharv.theme")
      .then((value) => {
        if (value === "light" || value === "dark") setTheme(value);
      })
      .catch(() => {});
  }, []);
  const isDark = theme === "dark" || (theme === "system" && system === "dark");
  async function apply(choice: Theme) {
    await SecureStore.setItemAsync("atharv.theme", choice);
    setTheme(choice);
  }
  return (
    <ThemeContext.Provider
      value={{ colors: isDark ? dark : light, theme, apply, dark: isDark }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
export const useTheme = () => useContext(ThemeContext);
export function Page({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const { colors } = useTheme(),
    insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={insets.top + 46}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 20,
          paddingBottom: insets.bottom + 30,
          gap: 15,
          width: "100%",
          maxWidth: 760,
          alignSelf: "center",
        }}
      >
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: Platform.select({ ios: "Georgia", android: "serif" }),
            fontSize: 34,
            color: colors.text,
          }}
        >
          {title}
        </Text>
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
export function Body({
  children,
  muted = false,
}: {
  children: ReactNode;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Text
      selectable
      style={{
        fontSize: 16,
        lineHeight: 24,
        color: muted ? colors.muted : colors.text,
      }}
    >
      {children}
    </Text>
  );
}
export function Heading({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text
      accessibilityRole="header"
      style={{ color: colors.text, fontSize: 19, fontWeight: "600" }}
    >
      {children}
    </Text>
  );
}
export function Card({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        padding: 16,
        gap: 12,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.card,
      }}
    >
      {children}
    </View>
  );
}
export function Action({
  label,
  onPress,
  quiet = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        minHeight: 46,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 15,
        paddingVertical: 9,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: quiet ? colors.line : colors.action,
        backgroundColor: quiet ? colors.card : colors.action,
        opacity: disabled ? 0.55 : pressed ? 0.8 : 1,
      })}
    >
      <Text
        style={{
          fontSize: 16,
          fontWeight: "600",
          textAlign: "center",
          color: quiet ? colors.text : colors.actionText,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Row({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
      }}
    >
      {children}
    </View>
  );
}
export function Field({ label, ...props }: TextInputProps & { label: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Body>{label}</Body>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={{
          minHeight: props.multiline ? 92 : 48,
          padding: 12,
          borderRadius: 9,
          borderWidth: 1,
          borderColor: colors.line,
          backgroundColor: colors.card,
          color: colors.text,
          fontSize: 17,
          textAlignVertical: props.multiline ? "top" : "center",
        }}
        {...props}
      />
    </View>
  );
}
export function ErrorText({ error }: { error: unknown }) {
  const { colors } = useTheme();
  if (!error) return null;
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ color: colors.error, fontSize: 16 }}
    >
      {error instanceof Error ? error.message : String(error)}
    </Text>
  );
}
export function Loading() {
  const { colors } = useTheme(),
    t = useCopy();
  return (
    <ActivityIndicator
      accessibilityLabel={t("Loading", "लोड हो रहा है")}
      color={colors.accent}
    />
  );
}
