import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type RefObject,
  useState,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Keyboard,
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
  background: "#FFFFFF",
  surface: "#F4F4F4",
  sidebar: "#F9F9F9",
  card: "#FFFFFF",
  bubble: "#F4F4F4",
  text: "#0D0D0D",
  muted: "#6E6E80",
  accent: "#10A37F",
  line: "#E5E5E5",
  action: "#0D0D0D",
  actionText: "#FFFFFF",
  error: "#D93025",
  warningBg: "#FEF7E0",
  warningText: "#8A5300",
  codeBg: "#F4F4F4",
  overlay: "rgba(0, 0, 0, 0.45)",
};

const dark = {
  background: "#212121",
  surface: "#2F2F2F",
  sidebar: "#171717",
  card: "#2A2A2A",
  bubble: "#2F2F2F",
  text: "#ECECEC",
  muted: "#B4B4B4",
  accent: "#10A37F",
  line: "#383838",
  action: "#FFFFFF",
  actionText: "#0D0D0D",
  error: "#F28B82",
  warningBg: "#332914",
  warningText: "#F6C96E",
  codeBg: "#171717",
  overlay: "rgba(0, 0, 0, 0.65)",
};

export type Colors = typeof light;
export type Theme = "system" | "light" | "dark";

const ThemeContext = createContext<{
  colors: Colors;
  theme: Theme;
  apply: (choice: Theme) => Promise<void>;
  dark: boolean;
}>({
  colors: light,
  theme: "system",
  apply: async () => {},
  dark: false,
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [theme, setTheme] = useState<Theme>("system");

  useEffect(() => {
    void SecureStore.getItemAsync("atharv.theme")
      .then((value) => {
        if (value === "light" || value === "dark" || value === "system") {
          setTheme(value);
        }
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

export function BrandMark({ size = 44 }: { size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        alignSelf: "center",
        borderRadius: size / 2,
        backgroundColor: "#F7F0E5",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <Image
        source={banyanLogo}
        accessible={false}
        resizeMode="contain"
        style={{ width: size * 0.86, height: size * 0.86 }}
      />
    </View>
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
  const { viewport, keyboardInset, updateKeyboardInset } =
    useAndroidKeyboardInset();
  const content = (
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
        paddingHorizontal: 18,
        paddingTop: 16,
        paddingBottom: footer ? 20 : insets.bottom + 30,
        gap: 14,
        width: "100%",
        maxWidth: 720,
        alignSelf: "center",
      }}
    >
      {centered && !chat && <BrandMark size={64} />}
      {title && (
        <Text
          accessibilityRole="header"
          style={{
            fontSize: centered ? 26 : 24,
            fontWeight: "600",
            letterSpacing: -0.4,
            textAlign: centered ? "center" : undefined,
            color: colors.text,
          }}
        >
          {title}
        </Text>
      )}
      {children}
    </ScrollView>
  );
  return (
    <View
      ref={viewport}
      collapsable={false}
      onLayout={updateKeyboardInset}
      style={{ flex: 1 }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: colors.background }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={insets.top + (chat ? 58 : 46)}
      >
        {content}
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
                maxWidth: 720,
                alignSelf: "center",
                paddingHorizontal: 16,
                paddingTop: 10,
                paddingBottom: Math.max(insets.bottom, keyboardInset) + 10,
                gap: 8,
              }}
            >
              {footer}
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </View>
  );
}

export function useAndroidKeyboardInset() {
  const viewport = useRef<View>(null);
  const [keyboardInset, setKeyboardInset] = useState(0);
  function updateKeyboardInset() {
    if (Platform.OS !== "android") return;
    const keyboard = Keyboard.metrics();
    if (!keyboard) {
      setKeyboardInset(0);
      return;
    }
    viewport.current?.measureInWindow((_, y, __, height) => {
      if (Keyboard.metrics()?.screenY === keyboard.screenY)
        setKeyboardInset(Math.max(0, Math.ceil(y + height - keyboard.screenY)));
    });
  }
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const show = Keyboard.addListener("keyboardDidShow", updateKeyboardInset);
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardInset(0),
    );
    updateKeyboardInset();
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return { viewport, keyboardInset, updateKeyboardInset };
}
export function Body({
  children,
  muted = false,
  size = 15,
}: {
  children: ReactNode;
  muted?: boolean;
  size?: number;
}) {
  const { colors } = useTheme();
  return (
    <Text
      selectable
      style={{
        fontSize: size,
        lineHeight: Math.round(size * 1.5),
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
      style={{
        color: colors.text,
        fontSize: 16,
        fontWeight: "600",
        letterSpacing: -0.2,
      }}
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
        borderRadius: 16,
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
  destructive = false,
  compact = false,
  busy = false,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  compact?: boolean;
  busy?: boolean;
}) {
  const { colors } = useTheme();
  const backgroundColor = destructive
    ? colors.error
    : quiet
      ? colors.surface
      : colors.action;
  const borderColor = destructive
    ? colors.error
    : quiet
      ? colors.line
      : colors.action;
  const textColor = destructive
    ? "#FFFFFF"
    : quiet
      ? colors.text
      : colors.actionText;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => ({
        minHeight: compact ? 38 : 46,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: compact ? 14 : 18,
        paddingVertical: compact ? 8 : 11,
        borderRadius: 999,
        borderWidth: 1,
        borderColor,
        backgroundColor,
        opacity: disabled && !busy ? 0.45 : pressed ? 0.78 : 1,
      })}
    >
      {busy ? (
        <ActionSpinner color={textColor} />
      ) : (
        <Text
          numberOfLines={1}
          style={{
            fontSize: compact ? 14 : 15,
            fontWeight: "600",
            textAlign: "center",
            color: textColor,
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

function ActionSpinner({ color }: { color: string }) {
  const progress = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) {
      progress.setValue(0);
      return;
    }
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 850,
        easing: Easing.linear,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);
  return (
    <Animated.View
      accessible={false}
      style={{
        width: 22,
        height: 22,
        transform: [
          {
            rotate: progress.interpolate({
              inputRange: [0, 1],
              outputRange: ["0deg", "360deg"],
            }),
          },
        ],
      }}
    >
      {Array.from({ length: 12 }, (_, index) => (
        <View
          key={index}
          style={{
            position: "absolute",
            width: 22,
            height: 22,
            alignItems: "center",
            transform: [{ rotate: `${index * 30}deg` }],
          }}
        >
          <View
            style={{
              width: 2,
              height: 5,
              borderRadius: 1,
              backgroundColor: color,
              opacity: 0.15 + index * 0.075,
            }}
          />
        </View>
      ))}
    </Animated.View>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: colors.surface,
        borderRadius: 12,
        padding: 3,
        gap: 3,
      }}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1,
              paddingVertical: 9,
              paddingHorizontal: 10,
              borderRadius: 9,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? colors.background : "transparent",
              borderWidth: active ? 1 : 0,
              borderColor: colors.line,
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 14,
                fontWeight: active ? "600" : "500",
                color: active ? colors.text : colors.muted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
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
  const { style, ...input } = props;
  return (
    <View style={{ gap: 6 }}>
      <Text
        style={{
          fontSize: 13,
          fontWeight: "500",
          color: colors.muted,
          marginLeft: 2,
        }}
      >
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        style={[
          {
            minHeight: props.multiline ? 92 : 46,
            paddingHorizontal: 14,
            paddingVertical: 11,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            color: colors.text,
            fontSize: 15,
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
      style={{ color: colors.error, fontSize: 14, lineHeight: 20 }}
    >
      {error instanceof Error ? error.message : String(error)}
    </Text>
  );
}

export function Loading() {
  const { colors } = useTheme();
  const t = useCopy();
  return (
    <ActivityIndicator
      accessibilityLabel={t("Loading", "लोड हो रहा है")}
      color={colors.muted}
    />
  );
}
