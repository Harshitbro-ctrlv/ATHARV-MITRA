import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import Feather from "@expo/vector-icons/Feather";
import {
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useCopy } from "./session";
import { useReducedMotion, useTheme } from "./ui";

export type ChatIcon = ComponentProps<typeof Feather>["name"];

export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  selected,
  filled,
}: {
  icon: ChatIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  selected?: boolean;
  filled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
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
}: {
  icon: ChatIcon;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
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
      <Feather name={icon} size={19} color={colors.text} />
      <Text style={{ color: colors.text, fontSize: 16, flexShrink: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function ChatPopup({
  title,
  close,
  children,
  top,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  top?: boolean;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const t = useCopy();
  return (
    <Modal
      transparent
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
    >
      <View style={[styles.overlay, top && styles.top]}>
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
  top: { alignItems: "flex-end", justifyContent: "flex-start", paddingTop: 62 },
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
