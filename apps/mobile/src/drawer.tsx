import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  conversationSummarySchema,
  type ConversationSummary,
} from "@atharv/contracts";
import { z } from "zod";
import { useHistory } from "./library";
import { request, useCopy, useSession } from "./session";
import {
  Action,
  BrandMark,
  ErrorText,
  Loading,
  useReducedMotion,
  useTheme,
} from "./ui";
import { ChatThemeToggle, IconButton } from "./chatControls";
import { useDrawerSwipe } from "./drawerSwipe";

export function ChatDrawer({
  visible,
  activeId,
  pinnedIds,
  onDeleted,
  onClose,
  onNewChat,
  onSelectChat,
  onNavigate,
}: {
  visible: boolean;
  activeId: string;
  pinnedIds: string[];
  onDeleted: (id: string) => void;
  onClose: () => void;
  onNewChat: () => void;
  onSelectChat: (id: string) => void;
  onNavigate: (
    path:
      | "/reader/library"
      | "/reader/image"
      | "/reader/settings"
      | "/reader/history"
      | "/reader/workspace",
    params?: Record<string, string>,
  ) => void;
}) {
  const { colors } = useTheme();
  const { profile } = useSession();
  const t = useCopy();
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const cache = useQueryClient();
  const history = useHistory();
  const [mounted, setMounted] = useState(visible);
  const [searching, setSearching] = useState(false);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<ConversationSummary>();
  const [draftTitle, setDraftTitle] = useState("");
  const progress = useRef(new Animated.Value(0)).current;
  const afterClose = useRef<() => void>(undefined);
  const closing = useRef(false);
  const closeTouches = useDrawerSwipe(
    onClose,
    "right",
    visible && !searching && !editing,
  );

  useEffect(() => {
    if (visible) {
      closing.current = false;
      setMounted(true);
    }
    const animation = Animated.timing(progress, {
      toValue: visible ? 1 : 0,
      duration: reduced ? 0 : visible ? 240 : 180,
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (!visible && finished) {
        setMounted(false);
        setSearching(false);
        setSearch("");
        setEditing(undefined);
        const next = afterClose.current;
        afterClose.current = undefined;
        next?.();
      }
    });
    return () => animation.stop();
  }, [visible, progress, reduced]);

  function leave(next: () => void) {
    if (closing.current) return;
    closing.current = true;
    afterClose.current = next;
    onClose();
  }

  const mutate = useMutation({
    mutationFn: async (change: { id: string; title?: string }) => {
      const path = "/conversations/" + encodeURIComponent(change.id);
      if (change.title === undefined) await request(path, "DELETE", z.null());
      else
        await request(path, "PATCH", conversationSummarySchema, {
          title: change.title,
        });
    },
    onSuccess: (_, { id, title }) => {
      setEditing(undefined);
      if (title === undefined) {
        cache.setQueryData<ConversationSummary[]>(["history"], (items) =>
          items?.filter((item) => item.id !== id),
        );
        cache.removeQueries({ queryKey: ["conversation", id], exact: true });
        cache.removeQueries({
          queryKey: ["conversation-share", id],
          exact: true,
        });
        onDeleted(id);
        if (id === activeId) leave(onNewChat);
      } else {
        void cache.invalidateQueries({
          queryKey: ["conversation", id],
          exact: true,
        });
      }
      void cache.invalidateQueries({ queryKey: ["history"] });
    },
  });

  function chatOptions(item: ConversationSummary) {
    Alert.alert(item.title, undefined, [
      {
        text: t("Rename", "नाम बदलें"),
        onPress: () => {
          setEditing(item);
          setDraftTitle(item.title);
        },
      },
      {
        text: t("Delete", "हटाएँ"),
        style: "destructive",
        onPress: () =>
          Alert.alert(
            t("Delete this conversation?", "यह बातचीत हटाएँ?"),
            item.title,
            [
              { text: t("Cancel", "रद्द करें"), style: "cancel" },
              {
                text: t("Delete", "हटाएँ"),
                style: "destructive",
                onPress: () => mutate.mutate({ id: item.id }),
              },
            ],
          ),
      },
      { text: t("Cancel", "रद्द करें"), style: "cancel" },
    ]);
  }

  const query = search.trim().toLocaleLowerCase();
  const chats = (history.data ?? []).filter((chat) =>
    chat.title.toLocaleLowerCase().includes(query),
  );
  const chatById = new Map(chats.map((chat) => [chat.id, chat]));
  const pinned = pinnedIds.flatMap((id) => {
    const chat = chatById.get(id);
    return chat ? [chat] : [];
  });
  const pinnedSet = new Set(pinnedIds);
  const recent = chats.filter((chat) => !pinnedSet.has(chat.id));
  const quickLinks = [
    {
      icon: "home-outline",
      label: t("Workspace", "कार्यस्थल"),
      open: () => onNavigate("/reader/workspace"),
    },
    {
      icon: "book-outline",
      label: t("Library", "पुस्तकालय"),
      open: () => onNavigate("/reader/library"),
    },
    {
      icon: "bookmark-outline",
      label: t("Saved passages", "सहेजे गए अंश"),
      open: () => onNavigate("/reader/library", { view: "saved" }),
    },
    {
      icon: "image-outline",
      label: t("Image observation", "चित्र अवलोकन"),
      open: () => onNavigate("/reader/image"),
    },
  ] as const;

  function chatRow(item: ConversationSummary) {
    if (editing?.id === item.id)
      return (
        <View key={item.id} style={styles.editor}>
          <TextInput
            accessibilityLabel={t("Conversation title", "बातचीत का शीर्षक")}
            value={draftTitle}
            onChangeText={setDraftTitle}
            maxLength={100}
            autoFocus
            editable={!mutate.isPending}
            style={[
              styles.searchInput,
              { color: colors.text, backgroundColor: colors.surface },
            ]}
          />
          <View style={styles.row}>
            <Action
              quiet
              compact
              label={t("Cancel", "रद्द करें")}
              disabled={mutate.isPending}
              onPress={() => setEditing(undefined)}
            />
            <Action
              compact
              label={t("Save", "सहेजें")}
              disabled={!draftTitle.trim() || mutate.isPending}
              onPress={() =>
                mutate.mutate({ id: item.id, title: draftTitle.trim() })
              }
            />
          </View>
        </View>
      );
    const active = item.id === activeId;
    return (
      <View
        key={item.id}
        style={[
          styles.row,
          styles.chat,
          active && { backgroundColor: colors.surface },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          style={styles.chatLabel}
          onPress={() => leave(() => onSelectChat(item.id))}
        >
          <Text
            numberOfLines={1}
            style={{
              color: colors.text,
              fontSize: 16,
              fontWeight: active ? "600" : "400",
            }}
          >
            {item.title}
          </Text>
        </Pressable>
        <IconButton
          icon="more-horizontal"
          label={t("Chat options", "चैट के विकल्प") + ": " + item.title}
          disabled={mutate.isPending}
          onPress={() => chatOptions(item)}
        />
      </View>
    );
  }

  if (!mounted) return null;
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View
        {...closeTouches}
        accessibilityViewIsModal
        style={[
          styles.fill,
          {
            backgroundColor: colors.sidebar,
            transform: [
              {
                translateX: progress.interpolate({
                  inputRange: [0, 1],
                  outputRange: [-width, 0],
                }),
              },
            ],
          },
        ]}
      >
        <SafeAreaView style={styles.fill}>
          <View style={styles.column}>
            <View style={[styles.row, styles.header]}>
              <BrandMark size={32} />
              <Text
                accessibilityRole="header"
                style={[styles.brand, { color: colors.text }]}
              >
                Atharv Mitra
              </Text>
              <ChatThemeToggle />
              <IconButton
                icon="x"
                label={t("Close navigation", "नेविगेशन बंद करें")}
                onPress={onClose}
              />
            </View>
            {searching && (
              <View
                style={[
                  styles.row,
                  styles.search,
                  { backgroundColor: colors.surface },
                ]}
              >
                <Ionicons
                  name="search-outline"
                  size={19}
                  color={colors.muted}
                />
                <TextInput
                  accessibilityLabel={t("Search chats", "बातचीत खोजें")}
                  placeholder={t("Search chats", "बातचीत खोजें")}
                  placeholderTextColor={colors.muted}
                  value={search}
                  onChangeText={setSearch}
                  autoFocus
                  autoCorrect={false}
                  style={[styles.searchInput, { flex: 1, color: colors.text }]}
                />
                <IconButton
                  icon="x"
                  label={t("Close search", "खोज बंद करें")}
                  onPress={() => {
                    setSearching(false);
                    setSearch("");
                  }}
                />
              </View>
            )}
            <ScrollView
              style={styles.fill}
              contentContainerStyle={styles.contents}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {!searching && (
                <View style={styles.links}>
                  {quickLinks.map(({ icon, label, open }) => (
                    <Pressable
                      key={icon}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.row,
                        styles.link,
                        pressed && { backgroundColor: colors.surface },
                      ]}
                      onPress={() => leave(open)}
                    >
                      <Ionicons name={icon} size={23} color={colors.text} />
                      <Text
                        style={{
                          color: colors.text,
                          fontSize: 19,
                          fontWeight: "600",
                          flex: 1,
                        }}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {pinned.length > 0 && (
                <>
                  <Text
                    accessibilityRole="header"
                    style={[styles.section, { color: colors.muted }]}
                  >
                    {t("Pinned", "पिन की गई")}
                  </Text>
                  {pinned.map(chatRow)}
                </>
              )}
              <Text
                accessibilityRole="header"
                style={[styles.section, { color: colors.muted }]}
              >
                {t("Chats", "बातचीत")}
              </Text>
              {history.isPending && <Loading />}
              <ErrorText error={history.error || mutate.error} />
              {history.isError && (
                <Action
                  quiet
                  compact
                  label={t("Retry", "फिर प्रयास करें")}
                  onPress={() => void history.refetch()}
                />
              )}
              {recent.map(chatRow)}
              {!chats.length && history.isSuccess && (
                <Text style={[styles.empty, { color: colors.muted }]}>
                  {query
                    ? t("No matching chats", "कोई मेल खाती बातचीत नहीं")
                    : t(
                        "Your chats will appear here",
                        "आपकी बातचीत यहाँ दिखाई देगी",
                      )}
                </Text>
              )}
            </ScrollView>
            <View
              style={[styles.row, styles.footer, { borderColor: colors.line }]}
            >
              <Pressable
                accessibilityRole="button"
                onPress={() => leave(onNewChat)}
                style={({ pressed }) => [
                  styles.row,
                  styles.newButton,
                  {
                    backgroundColor: colors.action,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Ionicons
                  name="create-outline"
                  size={22}
                  color={colors.actionText}
                />
                <Text
                  style={{
                    color: colors.actionText,
                    fontSize: 16,
                    fontWeight: "700",
                  }}
                >
                  {t("New chat", "नई चैट")}
                </Text>
              </Pressable>
              <View
                style={[
                  styles.row,
                  styles.footerTools,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.line,
                  },
                ]}
              >
                <IconButton
                  icon="search"
                  selected={searching}
                  label={t("Search chats", "बातचीत खोजें")}
                  onPress={() => {
                    setSearching(!searching);
                    setSearch("");
                  }}
                />
                <IconButton
                  icon="settings"
                  label={t("Settings", "सेटिंग")}
                  onPress={() => leave(() => onNavigate("/reader/settings"))}
                />
              </View>
            </View>
            {!!profile?.name && (
              <Text
                numberOfLines={1}
                style={[styles.account, { color: colors.muted }]}
              >
                {profile.name}
              </Text>
            )}
          </View>
        </SafeAreaView>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { flex: 1, width: "100%", maxWidth: 720, alignSelf: "center" },
  row: { flexDirection: "row", alignItems: "center" },
  header: { gap: 8, paddingHorizontal: 16, minHeight: 58 },
  brand: { flex: 1, fontSize: 17, fontWeight: "700" },
  contents: { paddingHorizontal: 16, paddingBottom: 18 },
  links: { gap: 4, marginTop: 12, marginBottom: 12 },
  link: { minHeight: 54, paddingHorizontal: 12, gap: 15, borderRadius: 14 },
  section: {
    paddingHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 8,
    fontSize: 14,
    fontWeight: "700",
  },
  chat: { minHeight: 49, borderRadius: 12 },
  chatLabel: {
    flex: 1,
    justifyContent: "center",
    minHeight: 49,
    paddingHorizontal: 12,
  },
  search: { marginHorizontal: 16, paddingStart: 12, borderRadius: 20, gap: 8 },
  searchInput: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 12,
    fontSize: 16,
  },
  editor: { gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  empty: { paddingHorizontal: 12, paddingVertical: 8 },
  footer: {
    justifyContent: "space-between",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  newButton: { minHeight: 48, borderRadius: 24, gap: 8, paddingHorizontal: 16 },
  footerTools: { borderRadius: 24, borderWidth: StyleSheet.hairlineWidth },
  account: { fontSize: 12, paddingHorizontal: 20, paddingBottom: 6 },
});
