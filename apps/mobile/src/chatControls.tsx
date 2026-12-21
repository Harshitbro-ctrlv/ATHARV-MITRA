import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import Feather from "@expo/vector-icons/Feather";
import * as Clipboard from "expo-clipboard";
import { useMutation } from "@tanstack/react-query";
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutRectangle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCopy } from "./session";
import { useReducedMotion, useTheme } from "./ui";

export type ChatIcon = ComponentProps<typeof Feather>["name"];

export const ChatPopupBoundary = createContext<
  React.RefObject<View | null> | undefined
>(undefined);

export function useCopyFeedback(errorMessage: string, onSuccess?: () => void) {
  const copy = useMutation({
    mutationFn: async (value: string) => {
      if (!(await Clipboard.setStringAsync(value)))
        throw new Error(errorMessage);
    },
    onSuccess,
  });
  const { isSuccess, reset } = copy;
  useEffect(() => {
    if (!isSuccess) return;
    const timer = setTimeout(reset, 2000);
    return () => clearTimeout(timer);
  }, [isSuccess, reset]);
  return copy;
}

export function IconButton({
  icon,
  label,
  onPress,
  onAnchorPress,
  disabled,
  selected,
  filled,
}: {
  icon: ChatIcon;
  label: string;
  onPress?: () => void;
  onAnchorPress?: (anchor: LayoutRectangle) => void;
  disabled?: boolean;
  selected?: boolean;
  filled?: boolean;
}) {
  const { colors } = useTheme();
  const button = useRef<View>(null);
  return (
    <Pressable
      ref={button}
      collapsable={false}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={
        onAnchorPress
          ? () =>
              button.current?.measureInWindow((x, y, width, height) => {
                if (width > 0 && height > 0)
                  onAnchorPress({ x, y, width, height });
              })
          : onPress
      }
      style={({ pressed }) => [
        styles.icon,
        {
          opacity: disabled ? 0.4 : pressed ? 0.68 : 1,
          backgroundColor: filled
            ? colors.action
            : selected
              ? colors.card
              : "transparent",
        },
      ]}
    >
      <Feather
        name={icon}
        size={20}
        color={
          filled ? colors.actionText : selected ? colors.accent : colors.text
        }
      />
    </Pressable>
  );
}

export function MenuAction({
  icon,
  label,
  onPress,
  disabled,
  destructive,
}: {
  icon: ChatIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  const { colors } = useTheme();
  const color = destructive ? colors.error : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.item,
        {
          backgroundColor: pressed ? colors.background : undefined,
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <Feather name={icon} size={19} color={color} />
      <Text
        style={{
          color,
          fontSize: 16,
          fontWeight: destructive ? "600" : "500",
          flexShrink: 1,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ChatPopup({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const t = useCopy();
  const boundary = useContext(ChatPopupBoundary);
  const overlay = useRef<View>(null);
  const [bottomSpace, setBottomSpace] = useState(0);
  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
    >
      <View
        ref={overlay}
        collapsable={false}
        style={[styles.overlay, { paddingBottom: 16 + bottomSpace }]}
        onLayout={({ nativeEvent: { layout } }) => {
          overlay.current?.measureInWindow((_, y) =>
            boundary?.current?.measureInWindow((_, top) => {
              setBottomSpace(
                Math.max(
                  0,
                  Math.min(layout.height - 64, layout.height - (top - y)),
                ),
              );
            }),
          );
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Close", "बंद करें")}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.panel,
            { backgroundColor: colors.card, borderColor: colors.line },
          ]}
        >
          <View style={styles.heading}>
            <Text
              accessibilityRole="header"
              style={{ color: colors.muted, flex: 1, fontWeight: "600" }}
            >
              {title}
            </Text>
            <IconButton icon="x" label={t("Close", "बंद करें")} onPress={close} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            bounces={false}
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: 6 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function MenuCaption({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Text
      numberOfLines={2}
      style={{
        color: colors.muted,
        fontSize: 13,
        fontWeight: "600",
        paddingHorizontal: 12,
        paddingVertical: 8,
      }}
    >
      {children}
    </Text>
  );
}

export function MenuDivider() {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.line,
        marginHorizontal: 12,
        marginVertical: 3,
      }}
    />
  );
}

export function AnchoredChatMenu({
  anchor,
  close,
  children,
  align = "center",
}: {
  anchor: LayoutRectangle;
  close: () => void;
  children: ReactNode;
  align?: "center" | "end";
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const t = useCopy();
  const [viewport, setViewport] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [panelHeight, setPanelHeight] = useState(0);
  const overlay = useRef<View>(null);
  const boundary = useContext(ChatPopupBoundary);
  const [composerTop, setComposerTop] = useState<number>();
  const edge = 12;
  const leftBound = insets.left + edge;
  const rightBound = viewport.width - insets.right - edge;
  const topBound = insets.top + edge;
  const bottomBound =
    Math.min(
      viewport.height - insets.bottom,
      composerTop === undefined ? Infinity : composerTop - viewport.y,
    ) - edge;
  const width = Math.max(
    0,
    Math.min(align === "end" ? 260 : 248, rightBound - leftBound),
  );
  const x = anchor.x - viewport.x;
  const y = anchor.y - viewport.y;
  const desiredLeft =
    align === "end" ? x + anchor.width - width : x + (anchor.width - width) / 2;
  const left = Math.max(leftBound, Math.min(desiredLeft, rightBound - width));
  const below = y + anchor.height + 6;
  const above = y - panelHeight - 6;
  const top = Math.max(
    topBound,
    Math.min(
      below + panelHeight <= bottomBound || above < topBound ? below : above,
      bottomBound - panelHeight,
    ),
  );

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
    >
      <View
        ref={overlay}
        collapsable={false}
        style={styles.menuOverlay}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          boundary?.current?.measureInWindow((_, y) => setComposerTop(y));
          overlay.current?.measureInWindow((x, y) =>
            setViewport({ x, y, width, height }),
          );
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("Close menu", "मेनू बंद करें")}
          onPress={close}
          style={StyleSheet.absoluteFill}
        />
        {width > 0 && (
          <View
            accessibilityViewIsModal
            onLayout={(event) =>
              setPanelHeight(event.nativeEvent.layout.height)
            }
            style={[
              styles.anchoredPanel,
              {
                left,
                top,
                width,
                maxHeight: Math.max(1, bottomBound - topBound),
                opacity: panelHeight > 0 ? 1 : 0,
                backgroundColor: colors.card,
                borderColor: colors.line,
              },
            ]}
          >
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              style={{ flexGrow: 0 }}
            >
              {children}
            </ScrollView>
          </View>
        )}
      </View>
    </Modal>
  );
}

export function ChatThemeToggle() {
  const { dark, apply, colors } = useTheme();
  const t = useCopy();
  const reduced = useReducedMotion();
  const phase = useRef(new Animated.Value(dark ? 1 : 0)).current;
  const label = dark
    ? t("Switch to light mode", "लाइट मोड चालू करें")
    : t("Switch to dark mode", "डार्क मोड चालू करें");
  useEffect(() => {
    const animation = Animated.timing(phase, {
      toValue: dark ? 1 : 0,
      duration: reduced ? 0 : 220,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [dark, phase, reduced]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.icon}
      onPress={() => void apply(dark ? "light" : "dark").catch(() => {})}
    >
      <Animated.View
        style={{
          position: "absolute",
          opacity: phase.interpolate({
            inputRange: [0, 1],
            outputRange: [1, 0],
          }),
          transform: [
            {
              rotate: phase.interpolate({
                inputRange: [0, 1],
                outputRange: ["0deg", "65deg"],
              }),
            },
          ],
        }}
      >
        <Feather name="sun" size={20} color={colors.text} />
      </Animated.View>
      <Animated.View
        style={{
          opacity: phase,
          transform: [
            {
              rotate: phase.interpolate({
                inputRange: [0, 1],
                outputRange: ["-65deg", "0deg"],
              }),
            },
          ],
        }}
      >
        <Feather name="moon" size={20} color={colors.text} />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  item: {
    minHeight: 46,
    paddingHorizontal: 12,
    alignItems: "center",
    flexDirection: "row",
    gap: 12,
    borderRadius: 12,
  },
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
    backgroundColor: "rgba(20,13,9,0.48)",
  },
  menuOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.10)" },
  anchoredPanel: {
    position: "absolute",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    padding: 8,
    elevation: 12,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  panel: {
    width: "100%",
    maxWidth: 330,
    maxHeight: "90%",
    padding: 10,
    gap: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  heading: { flexDirection: "row", alignItems: "center", paddingStart: 12 },
});
