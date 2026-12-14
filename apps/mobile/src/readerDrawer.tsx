import { useEffect, useRef } from "react";
import {
  Animated,
  Alert,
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
import Feather from "@expo/vector-icons/Feather";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { SafeAreaView } from "react-native-safe-area-context";
import { useHistory } from "./library";
import { request, useCopy, useSession } from "./session";
import { BrandMark, ErrorText, useTheme } from "./ui";
import { ChatThemeToggle, IconButton, type ChatIcon } from "./chatControls";

export function ReaderDrawer({
  dismiss,
  reduced,
  activeChat,
  conversationId,
}: {
  dismiss: () => void;
  reduced: boolean;
  activeChat: boolean;
  conversationId: string;
}) {
  const { colors } = useTheme();
  const { profile } = useSession();
  const router = useRouter();
  const t = useCopy();
  const history = useHistory();
  const cache = useQueryClient();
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

  const remove = useMutation({
    mutationFn: (id: string) =>
      request("/conversations/" + encodeURIComponent(id), "DELETE", z.null()),
    onSuccess: (_, id) => {
      cache.setQueryData<typeof history.data>(["history"], (items) =>
        items?.filter((item) => item.id !== id),
      );
      cache.removeQueries({ queryKey: ["conversation", id], exact: true });
      cache.removeQueries({
        queryKey: ["conversation-share", id],
        exact: true,
      });
      void cache.invalidateQueries({ queryKey: ["history"] });
      if (id === conversationId)
        close(() => router.setParams({ id: "", fresh: String(Date.now()) }));
    },
  });

  const links = [
    {
      path: "/reader/workspace",
      label: t("Workspace", "कार्यस्थल"),
      icon: "home",
    },
    {
      path: "/reader/history",
      label: t("Chat history", "बातचीत का इतिहास"),
      icon: "clock",
    },
    {
      path: "/reader/library",
      label: t("Knowledge library", "ज्ञान पुस्तकालय"),
      icon: "book-open",
    },
    {
      path: "/reader/image",
      label: t("Image observation", "चित्र का अवलोकन"),
      icon: "image",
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
              <IconButton
                icon="x"
                label={t("Close navigation", "नेविगेशन बंद करें")}
                onPress={() => close()}
              />
            </View>
            <ScrollView contentContainerStyle={styles.links}>
              {activeChat && (
                <DrawerItem
                  primary
                  icon="edit"
                  label={t("New chat", "नई बातचीत")}
                  onPress={() =>
                    close(() =>
                      router.dismissTo({
                        pathname: "/reader/chat",
                        params: { fresh: String(Date.now()) },
                      }),
                    )
                  }
                />
              )}
              {links.map((link) => (
                <DrawerItem
                  key={link.path}
                  label={link.label}
                  icon={link.icon}
                  onPress={() => close(() => router.navigate(link.path))}
                />
              ))}
              <DrawerItem
                icon="bookmark"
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
                    <View key={item.id} style={styles.recent}>
                      <View style={{ flex: 1 }}>
                        <DrawerItem
                          label={item.title}
                          icon="message-square"
                          onPress={() =>
                            close(() =>
                              router.dismissTo({
                                pathname: "/reader/chat",
                                params: { id: item.id },
                              }),
                            )
                          }
                        />
                      </View>
                      <IconButton
                        icon="trash-2"
                        disabled={remove.isPending}
                        label={t("Delete chat", "चैट हटाएँ") + ": " + item.title}
                        onPress={() =>
                          Alert.alert(
                            t("Delete this conversation?", "यह बातचीत हटाएँ?"),
                            item.title,
                            [
                              { text: t("Cancel", "रद्द करें"), style: "cancel" },
                              {
                                text: t("Delete", "हटाएँ"),
                                style: "destructive",
                                onPress: () => remove.mutate(item.id),
                              },
                            ],
                          )
                        }
                      />
                    </View>
                  ))}
                </>
              )}
              <ErrorText error={remove.error} />
            </ScrollView>
            <View style={[styles.account, { borderColor: colors.line }]}>
              <View style={{ flex: 1 }}>
                <DrawerItem
                  icon="settings"
                  label={t("Settings and account", "सेटिंग और खाता")}
                  detail={profile?.name}
                  onPress={() =>
                    close(() => router.navigate("/reader/settings"))
                  }
                />
              </View>
              <ChatThemeToggle />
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
  icon,
  onPress,
}: {
  label: string;
  detail?: string;
  primary?: boolean;
  icon: ChatIcon;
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
      <Feather
        name={icon}
        size={18}
        color={primary ? colors.actionText : colors.text}
      />
      <View style={{ flex: 1 }}>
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
      </View>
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
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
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
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 4,
  },
  recent: { flexDirection: "row", alignItems: "center" },
});
