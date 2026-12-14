import { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useHistory } from "./library";
import { useCopy, useSession } from "./session";
import { BrandMark, useTheme } from "./ui";

export function ReaderDrawer({
  dismiss,
  reduced,
}: {
  dismiss: () => void;
  reduced: boolean;
}) {
  const { colors } = useTheme();
  const { profile } = useSession();
  const router = useRouter();
  const t = useCopy();
  const history = useHistory();
  const { width } = useWindowDimensions();
  const drawerWidth = Math.min(340, width - 40);
  const animation = useRef(new Animated.Value(0)).current;
  const closing = useRef(false);
  useEffect(() => {
    if (closing.current) return;
    const entry = Animated.timing(animation, {
      toValue: 1,
      duration: reduced ? 0 : 230,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    entry.start();
    return () => entry.stop();
  }, [animation, reduced]);

  function close(next?: () => void) {
    if (closing.current) return;
    closing.current = true;
    Animated.timing(animation, {
      toValue: 0,
      duration: reduced ? 0 : 170,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (!finished) return;
      dismiss();
      next?.();
    });
  }

  const links = [
    {
      path: "/reader/history",
      label: t("Chat history", "बातचीत का इतिहास"),
    },
    {
      path: "/reader/library",
      label: t("Knowledge library", "ज्ञान पुस्तकालय"),
    },
    {
      path: "/reader/image",
      label: t("Image observation", "चित्र का अवलोकन"),
    },
  ] as const;
  return (
    <Modal
      transparent
      visible
      animationType="none"
      onRequestClose={() => close()}
    >
      <View style={styles.frame}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity: animation }]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Close navigation", "नेविगेशन बंद करें")}
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "rgba(20,13,9,0.58)" },
            ]}
            onPress={() => close()}
          />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          style={{
            width: drawerWidth,
            backgroundColor: colors.card,
            transform: [
              {
                translateX: animation.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-drawerWidth, 0],
                }),
              },
            ],
          }}
        >
          <SafeAreaView style={{ flex: 1 }}>
            <View style={styles.brand}>
              <BrandMark size={38} />
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: colors.text }]}
              >
                ATHARV-MITRA
              </Text>
              <DrawerItem label={t("Close", "बंद करें")} onPress={() => close()} />
            </View>
            <ScrollView contentContainerStyle={styles.links}>
              <DrawerItem
                primary
                label={t("+ New chat", "+ नई बातचीत")}
                onPress={() =>
                  close(() =>
                    router.dismissTo({
                      pathname: "/reader/chat",
                      params: { fresh: String(Date.now()) },
                    }),
                  )
                }
              />
              {links.map((link) => (
                <DrawerItem
                  key={link.path}
                  label={link.label}
                  onPress={() => close(() => router.navigate(link.path))}
                />
              ))}
              <DrawerItem
                label={t("Saved passages", "सहेजे गए अंश")}
                onPress={() =>
                  close(() =>
                    router.navigate({
                      pathname: "/reader/library",
                      params: { view: "saved" },
                    }),
                  )
                }
              />
              {!!history.data?.length && (
                <>
                  <Text
                    accessibilityRole="header"
                    style={[styles.section, { color: colors.muted }]}
                  >
                    {t("Recent chats", "हाल की बातचीत")}
                  </Text>
                  {history.data.slice(0, 8).map((item) => (
                    <DrawerItem
                      key={item.id}
                      label={item.title}
                      onPress={() =>
                        close(() =>
                          router.dismissTo({
                            pathname: "/reader/chat",
                            params: { id: item.id },
                          }),
                        )
                      }
                    />
                  ))}
                </>
              )}
            </ScrollView>
            <View style={[styles.account, { borderColor: colors.line }]}>
              <DrawerItem
                label={t("Settings and account", "सेटिंग और खाता")}
                detail={profile?.name}
                onPress={() => close(() => router.navigate("/reader/settings"))}
              />
            </View>
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function DrawerItem({
  label,
  detail,
  primary,
  onPress,
}: {
  label: string;
  detail?: string;
  primary?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        {
          backgroundColor: primary
            ? colors.action
            : pressed
              ? colors.background
              : "transparent",
        },
      ]}
    >
      <Text
        numberOfLines={2}
        style={{
          color: primary ? colors.actionText : colors.text,
          fontSize: 15,
          fontWeight: primary ? "700" : "500",
        }}
      >
        {label}
      </Text>
      {detail && (
        <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13 }}>
          {detail}
        </Text>
      )}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  frame: { flex: 1, flexDirection: "row" },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  title: { fontSize: 15, fontWeight: "700", flex: 1 },
  links: { paddingHorizontal: 12, paddingBottom: 16, gap: 4 },
  item: {
    minHeight: 48,
    justifyContent: "center",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  section: {
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 4,
    fontSize: 13,
    fontWeight: "600",
  },
  account: {
    marginHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
  },
});
