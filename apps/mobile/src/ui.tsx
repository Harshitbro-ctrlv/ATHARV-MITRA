import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Image,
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
import banyanLogo from "../assets/banyan-logo.png";

const light = {
  background: "#FAF4E9",
  card: "#FFFCF5",
  text: "#38271D",
  muted: "#635041",
  accent: "#855320",
  line: "#DFCDB6",
  action: "#38271D",
  actionText: "#FFF4E2",
  error: "#9B3227",
};
const dark = {
  background: "#1B1511",
  card: "#261D17",
  text: "#FFF9ED",
  muted: "#D0BBA5",
  accent: "#E9BA72",
  line: "#5E4A37",
  action: "#EACA93",
  actionText: "#1B1511",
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
export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((preference) => {
        if (live) setReduced(preference);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduced,
    );
    return () => {
      live = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}
export const useTheme = () => useContext(ThemeContext);
export function BrandMark({ size = 48 }: { size?: number }) {
  return (
    <Image
      source={banyanLogo}
      accessible={false}
      resizeMode="contain"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.22,
        alignSelf: "center",
        backgroundColor: "#F7F0E5",
      }}
    />
  );
}
export function Page({
  title,
  children,
  footer,
  centered = false,
  follow,
  scrollRef,
  chat = false,
  onAwayFromBottom,
}: {
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  centered?: boolean;
  follow?: string;
  scrollRef?: RefObject<ScrollView | null>;
  chat?: boolean;
  onAwayFromBottom?: (away: boolean) => void;
}) {
  const { colors } = useTheme(),
    insets = useSafeAreaInsets();
  const internalScroll = useRef<ScrollView>(null);
  const scroll = scrollRef ?? internalScroll;
  const lastFollow = useRef<string | undefined>(undefined);
  const nearBottom = useRef(true);
  const reduced = useReducedMotion();
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={insets.top + 46}
    >
      <ScrollView
        ref={scroll}
        onScroll={
          follow === undefined
            ? undefined
            : ({ nativeEvent }) => {
                nearBottom.current =
                  nativeEvent.contentSize.height -
                    nativeEvent.layoutMeasurement.height -
                    nativeEvent.contentOffset.y <
                  100;
                onAwayFromBottom?.(!nearBottom.current);
              }
        }
        scrollEventThrottle={32}
        onContentSizeChange={
          follow === undefined
            ? undefined
            : () => {
                if (follow !== lastFollow.current) {
                  const animate = lastFollow.current !== undefined && !reduced;
                  lastFollow.current = follow;
                  if (nearBottom.current && follow)
                    scroll.current?.scrollToEnd({ animated: animate });
                }
              }
        }
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: centered ? 1 : undefined,
          justifyContent: centered ? "center" : undefined,
          padding: 20,
          paddingBottom: footer ? 20 : insets.bottom + 30,
          gap: 15,
          width: "100%",
          maxWidth: 760,
          alignSelf: "center",
        }}
      >
        {centered && <BrandMark size={76} />}
        {title && (
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: Platform.select({ ios: "Georgia", android: "serif" }),
              fontSize: 32,
              textAlign: centered ? "center" : undefined,
              color: colors.text,
            }}
          >
            {title}
          </Text>
        )}
        {children}
      </ScrollView>
      {footer && (
        <View
          style={{
            borderTopWidth: chat ? 0 : 1,
            borderColor: colors.line,
            backgroundColor: chat ? colors.background : colors.card,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 760,
              alignSelf: "center",
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: insets.bottom + 10,
              gap: 8,
            }}
          >
            {footer}
          </View>
        </View>
      )}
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
  borderless = false,
  selected,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
  borderless?: boolean;
  selected?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 15,
        paddingVertical: 9,
        borderRadius: 10,
        borderWidth: borderless ? 0 : 1,
        borderColor: quiet ? colors.line : colors.action,
        backgroundColor: borderless
          ? "transparent"
          : quiet
            ? colors.card
            : colors.action,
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
export function Field({
  label,
  hideLabel,
  ...props
}: TextInputProps & { label: string; hideLabel?: boolean }) {
  const { colors } = useTheme();
  const { style, ...input } = props;
  return (
    <View style={{ gap: 6 }}>
      {!hideLabel && <Body>{label}</Body>}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[
          {
            minHeight: props.multiline ? 92 : 48,
            padding: 12,
            borderRadius: 9,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.card,
            color: colors.text,
            fontSize: 17,
            textAlignVertical: props.multiline ? "top" : "center",
          },
          style,
        ]}
        {...input}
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
