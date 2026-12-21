import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  Animated,
  Share,
  View,
  Text,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  LayoutAnimation,
  Keyboard,
  type LayoutRectangle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";
import * as Speech from "expo-speech";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  chatResultSchema,
  conversationDetailSchema,
  conversationSummarySchema,
  shareLinkSchema,
  emptyResultSchema,
  type ChatTurn,
  type ConversationDetail,
} from "@atharv/contracts";
import { useCopy, useSession, request } from "../../src/session";
import { VoiceInput } from "../../src/media";
import { Passage } from "../../src/library";
import { ChatDrawer } from "../../src/drawer";
import { MarkdownText } from "../../src/markdown";
import {
  AnchoredChatMenu,
  ChatPopup,
  ChatPopupBoundary,
  IconButton,
  MenuAction,
  MenuCaption,
  MenuDivider,
  useCopyFeedback,
} from "../../src/chatControls";
import { useChatPins } from "../../src/chatPins";
import { useDrawerSwipe } from "../../src/drawerSwipe";
import {
  Page,
  Heading,
  Body,
  Action,
  ErrorText,
  Field,
  Row,
  Loading,
  useReducedMotion,
  useTheme,
} from "../../src/ui";
function ConversationSkeleton() {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const t = useCopy();
  const pulse = useRef(new Animated.Value(0.55)).current;

  useEffect(() => {
    if (reduced) {
      pulse.setValue(0.8);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduced]);

  return (
    <Animated.View
      accessibilityRole="progressbar"
      accessibilityLabel={t("Loading conversation", "बातचीत लोड हो रही है")}
      style={{
        gap: 11,
        paddingVertical: 10,
        opacity: pulse,
        alignSelf: "stretch",
      }}
    >
      <View
        style={{
          alignSelf: "flex-end",
          width: "64%",
          height: 52,
          marginBottom: 16,
          borderRadius: 20,
          backgroundColor: colors.bubble,
        }}
      />
      {(["96%", "87%", "93%", "60%"] as const).map((width, index) => (
        <View
          key={index}
          style={{
            width,
            height: 13,
            borderRadius: 7,
            backgroundColor: colors.line,
          }}
        />
      ))}
      <View
        style={{
          width: "72%",
          height: 13,
          borderRadius: 7,
          backgroundColor: colors.line,
        }}
      />
    </Animated.View>
  );
}

function ThinkingIndicator() {
  const { colors } = useTheme();
  const t = useCopy();
  const reduced = useReducedMotion();
  const phase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) {
      phase.setValue(0.5);
      return;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(phase, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
          isInteraction: false,
        }),
        Animated.timing(phase, {
          toValue: 0,
          duration: 750,
          useNativeDriver: true,
          isInteraction: false,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [phase, reduced]);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={t("Preparing answer", "उत्तर तैयार हो रहा है")}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingVertical: 9,
      }}
    >
      <Text style={{ color: colors.muted, fontSize: 14, fontWeight: "500" }}>
        {t("Thinking", "सोच रहा है")}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {[
          [1, 0.3, 0.3],
          [0.3, 1, 0.3],
          [0.3, 0.3, 1],
        ].map((outputRange, index) => (
          <Animated.View
            key={index}
            style={{
              width: 5,
              height: 5,
              borderRadius: 3,
              backgroundColor: colors.accent,
              opacity: reduced
                ? 0.75
                : phase.interpolate({ inputRange: [0, 0.5, 1], outputRange }),
            }}
          />
        ))}
      </View>
    </View>
  );
}

function LatestMessageButton({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const t = useCopy();
  const appearance = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) {
      appearance.setValue(1);
      return;
    }
    const animation = Animated.timing(appearance, {
      toValue: 1,
      duration: 160,
      useNativeDriver: true,
      isInteraction: false,
    });
    animation.start();
    return () => animation.stop();
  }, [appearance, reduced]);
  return (
    <Animated.View
      style={[
        styles.jump,
        {
          backgroundColor: colors.card,
          borderColor: colors.line,
          opacity: appearance,
          transform: [
            {
              scale: appearance.interpolate({
                inputRange: [0, 1],
                outputRange: [0.88, 1],
              }),
            },
          ],
        },
      ]}
    >
      <IconButton
        icon="arrow-down"
        label={t("Jump to latest message", "नवीनतम संदेश पर जाएँ")}
        onPress={onPress}
      />
    </Animated.View>
  );
}

function Turn({
  turn,
  id,
  onShare,
  onNotice,
  speaking,
  onRead,
}: {
  turn: ChatTurn;
  id: string;
  onShare: () => void;
  onNotice: (message: string) => void;
  speaking: boolean;
  onRead: () => void;
}) {
  const t = useCopy(),
    cache = useQueryClient(),
    [expanded, setExpanded] = useState(false),
    [actions, setActions] = useState<LayoutRectangle>(),
    [edit, setEdit] = useState<string | null>(null);
  const router = useRouter();
  const { profile } = useSession();
  // The current API identifies turns with timestamped MongoDB ObjectIds.
  const timestamp = new Date(Number.parseInt(turn.id.slice(0, 8), 16) * 1000);
  const answerDate = new Intl.DateTimeFormat(
    profile?.preferredLanguage === "hi" ? "hi-IN" : "en-IN",
    {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    },
  ).format(timestamp);
  const turnPath =
    "/conversations/" +
    encodeURIComponent(id) +
    "/turns/" +
    encodeURIComponent(turn.id);
  const regenerate = useMutation({
    mutationFn: (input: { text: string; refreshResearch?: boolean }) =>
      request(turnPath, "PATCH", chatResultSchema, input),
    onSuccess: (result, { text, refreshResearch }) => {
      cache.setQueryData<ConversationDetail>(
        ["conversation", id],
        (current) =>
          current && {
            ...current,
            turns: current.turns.map((item) =>
              item.id !== turn.id
                ? item
                : {
                    id: result.messageId,
                    text,
                    answer: result.answer,
                    sources: result.sources,
                    kind: result.kind,
                    language: turn.language,
                  },
            ),
          },
      );
      setEdit(null);
      if (refreshResearch)
        onNotice(t("Answer refreshed", "उत्तर फिर से तैयार किया गया"));
      void cache.invalidateQueries({ queryKey: ["history"] });
    },
  });
  const branch = useMutation({
    mutationFn: () =>
      request(turnPath + "/branch", "POST", conversationSummarySchema, {}),
    onSuccess: (result) => {
      void cache.invalidateQueries({ queryKey: ["history"] });
      router.push({ pathname: "/reader/chat", params: { id: result.id } });
    },
  });
  const updating = regenerate.isPending || branch.isPending;
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const copyError = t("Could not copy this message.", "संदेश कॉपी नहीं हो सका।");
  const promptCopy = useCopyFeedback(copyError, () =>
    onNotice(t("Prompt copied", "प्रश्न कॉपी किया")),
  );
  const answerCopy = useCopyFeedback(copyError, () =>
    onNotice(t("Answer copied", "उत्तर कॉपी किया")),
  );
  const feedback = useMutation({
    mutationFn: (rating: "up" | "down") =>
      request("/feedback", "POST", emptyResultSchema, {
        conversationId: id,
        messageId: turn.id,
        rating,
      }),
    onSuccess: (_, rating) => {
      cache.setQueryData<ConversationDetail>(
        ["conversation", id],
        (prev) =>
          prev && {
            ...prev,
            turns: prev.turns.map((item) =>
              item.id === turn.id ? { ...item, rating } : item,
            ),
          },
      );
      onNotice(t("Feedback saved", "प्रतिक्रिया सहेजी गई"));
    },
  });
  return (
    <View style={{ gap: 12 }}>
      <View
        style={{
          alignSelf: "flex-end",
          maxWidth: "82%",
          borderRadius: 22,
          paddingHorizontal: 16,
          paddingVertical: 11,
          backgroundColor: colors.bubble,
        }}
      >
        <Body>{turn.text}</Body>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <IconButton
          icon={promptCopy.isSuccess ? "check" : "copy"}
          label={t("Copy prompt", "प्रश्न कॉपी करें")}
          disabled={promptCopy.isPending || promptCopy.isSuccess}
          onPress={() => promptCopy.mutate(turn.text)}
        />
        <IconButton
          icon="edit-2"
          label={t("Edit prompt", "प्रश्न बदलें")}
          disabled={updating}
          onPress={() => setEdit(turn.text)}
        />
      </View>
      {regenerate.isPending ? (
        <ThinkingIndicator />
      ) : (
        <>
          {["emergency", "medical"].includes(turn.kind) && (
            <Heading>{t("Safety guidance", "सुरक्षा मार्गदर्शन")}</Heading>
          )}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: colors.text, fontWeight: "600" }}>
              ATHARV-MITRA
            </Text>
          </View>
          <View
            style={
              turn.kind === "medical" || turn.kind === "emergency"
                ? {
                    backgroundColor: colors.warningBg,
                    borderLeftWidth: 3,
                    borderLeftColor: colors.warningText,
                    borderRadius: 10,
                    padding: 12,
                  }
                : undefined
            }
          >
            <MarkdownText content={turn.answer} />
          </View>
          {turn.sources.length > 0 && (
            <Action
              quiet
              label={
                (expanded
                  ? t("Hide sources", "स्रोत छिपाएँ")
                  : t("Read source passages", "स्रोत अंश पढ़ें")) +
                ` (${turn.sources.length})`
              }
              onPress={() => setExpanded(!expanded)}
            />
          )}
          {expanded &&
            turn.sources.map((source) => (
              <Passage key={source.id} passage={source} />
            ))}
          <Row>
            <IconButton
              icon={answerCopy.isSuccess ? "check" : "copy"}
              label={t("Copy answer", "उत्तर कॉपी करें")}
              disabled={answerCopy.isPending || answerCopy.isSuccess}
              onPress={() => answerCopy.mutate(turn.answer)}
            />
            <IconButton
              icon="thumbs-up"
              selected={turn.rating === "up"}
              disabled={feedback.isPending}
              label={t("Helpful", "सहायक")}
              onPress={() => feedback.mutate("up")}
            />
            <IconButton
              icon="thumbs-down"
              selected={turn.rating === "down"}
              disabled={feedback.isPending}
              label={t("Unhelpful", "असहायक")}
              onPress={() => feedback.mutate("down")}
            />
            <IconButton
              icon={speaking ? "volume-x" : "volume-2"}
              label={
                speaking ? t("Stop reading", "पढ़ना रोकें") : t("Read aloud", "सुनें")
              }
              onPress={onRead}
            />
            <IconButton
              icon="share-2"
              label={t("Share conversation", "बातचीत साझा करें")}
              onPress={onShare}
            />
            <IconButton
              icon="more-vertical"
              label={t("Answer actions", "उत्तर के विकल्प")}
              onAnchorPress={setActions}
            />
          </Row>
        </>
      )}
      {actions && (
        <AnchoredChatMenu anchor={actions} close={() => setActions(undefined)}>
          <MenuCaption>{answerDate}</MenuCaption>
          <MenuAction
            icon="git-branch"
            disabled={updating}
            label={t("Branch in new chat", "नई चैट में आगे बढ़ें")}
            onPress={() => {
              setActions(undefined);
              branch.mutate();
            }}
          />
          <MenuDivider />
          <MenuAction
            icon="refresh-cw"
            disabled={updating}
            label={t("Retry", "फिर प्रयास करें")}
            onPress={() => {
              setActions(undefined);
              regenerate.mutate({ text: turn.text });
            }}
          />
          <MenuAction
            icon="globe"
            disabled={updating}
            label={t("Search the web", "वेब पर खोजें")}
            onPress={() => {
              setActions(undefined);
              regenerate.mutate({ text: turn.text, refreshResearch: true });
            }}
          />
        </AnchoredChatMenu>
      )}
      {edit !== null && (
        <Modal
          animationType={reduced ? "none" : "slide"}
          onRequestClose={() => {
            if (!updating) setEdit(null);
          }}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
            <KeyboardAvoidingView
              style={{ flex: 1, padding: 16, gap: 16 }}
              behavior={Platform.OS === "ios" ? "padding" : undefined}
            >
              <Row>
                <IconButton
                  icon="x"
                  label={t("Cancel edit", "बदलाव रद्द करें")}
                  disabled={updating}
                  onPress={() => setEdit(null)}
                />
                <Heading>{t("Edit message", "संदेश बदलें")}</Heading>
              </Row>
              <Body muted>
                {t(
                  "Saving replaces this question and generates a new answer.",
                  "सहेजने पर प्रश्न बदल जाएगा और नया उत्तर बनेगा।",
                )}
              </Body>
              <View style={{ flex: 1 }}>
                {regenerate.isPending && <ThinkingIndicator />}
              </View>
              <Field
                label={t("Edit question", "प्रश्न बदलें")}
                multiline
                maxLength={2000}
                value={edit}
                onChangeText={setEdit}
                editable={!updating}
              />
              <ErrorText error={regenerate.error} />
              <Row>
                <Action
                  label={t("Save and resend", "सहेजें और भेजें")}
                  disabled={
                    updating || !edit.trim() || edit.trim() === turn.text
                  }
                  onPress={() => regenerate.mutate({ text: edit.trim() })}
                />
                <Action
                  quiet
                  label={t("Cancel", "रद्द करें")}
                  disabled={updating}
                  onPress={() => setEdit(null)}
                />
              </Row>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
      )}
      <ErrorText
        error={
          feedback.error ||
          promptCopy.error ||
          answerCopy.error ||
          (!edit && regenerate.error) ||
          branch.error
        }
      />
    </View>
  );
}
export default function Chat() {
  const { id, fresh } = useLocalSearchParams<{ id?: string; fresh?: string }>();
  return (
    <Conversation key={id || fresh || "new"} initialId={id || undefined} />
  );
}

function Conversation({ initialId }: { initialId?: string }) {
  const t = useCopy(),
    { profile } = useSession(),
    cache = useQueryClient();
  const [id, setId] = useState(initialId ?? ""),
    [text, setText] = useState(""),
    [voice, setVoice] = useState(false);
  const router = useRouter();
  const { colors } = useTheme();
  const language = profile!.preferredLanguage;
  const detail = useQuery({
    queryKey: ["conversation", id],
    enabled: !!id,
    queryFn: () =>
      request(
        "/conversations/" + encodeURIComponent(id),
        "GET",
        conversationDetailSchema,
      ),
  });
  const send = useMutation({
    mutationFn: (question: string) =>
      request("/chat", "POST", chatResultSchema, {
        text: question,
        language,
        ...(id ? { conversationId: id } : {}),
      }),
    onSuccess: (answer, question) => {
      const turn: ChatTurn = {
        id: answer.messageId,
        answer: answer.answer,
        kind: answer.kind,
        sources: answer.sources,
        text: question,
        language,
      };
      cache.setQueryData<ConversationDetail>(
        ["conversation", answer.conversationId],
        (previous) => ({
          id: answer.conversationId,
          title: previous?.title ?? question,
          turns: [...(previous?.turns ?? []), turn],
        }),
      );
      setId(answer.conversationId);
      setText("");
      void cache.invalidateQueries({ queryKey: ["history"] });
    },
  });
  const [drawer, setDrawer] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [menu, setMenu] = useState<LayoutRectangle>();
  const [sharing, setSharing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [finding, setFinding] = useState(false);
  const pins = useChatPins();
  const isPinned = pins.query.data?.includes(id) ?? false;
  const openDrawer = useCallback(() => {
    Keyboard.dismiss();
    setDrawer(true);
  }, []);
  const drawerTouches = useDrawerSwipe(
    openDrawer,
    "left",
    !drawer && !finding && !menu && !voice && !sharing,
  );
  const [search, setSearch] = useState("");
  const [matchIndex, setMatchIndex] = useState(0);
  const [away, setAway] = useState(false);
  const [speaking, setSpeaking] = useState<string>();
  const speechRequest = useRef(0);
  useFocusEffect(
    useCallback(
      () => () => {
        speechRequest.current += 1;
        setSpeaking(undefined);
        void Speech.stop().catch(() => {});
      },
      [],
    ),
  );
  const [notice, setNotice] = useState("");
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const scroll = useRef<ScrollView>(null);
  const input = useRef<TextInput>(null);
  const composer = useRef<View>(null);
  const offsets = useRef(new Map<string, number>());
  const reduced = useReducedMotion();
  const pending = send.isPending || (!!id && !detail.data);
  const turns = detail.data?.turns ?? [];
  const active = turns.length > 0;
  const hasMessages = active || send.isPending;
  const freshChat = !id && !hasMessages;
  const [greetingChoice] = useState(() => Math.floor(Math.random() * 5));
  const [hour, setHour] = useState(() => new Date().getHours());
  useFocusEffect(
    useCallback(() => {
      if (!freshChat) return;
      const updateHour = () => setHour(new Date().getHours());
      updateHour();
      const timer = setInterval(updateHour, 30_000);
      return () => clearInterval(timer);
    }, [freshChat]),
  );
  const name = profile?.name.trim().split(/\s+/)[0];
  const address = name ? `, ${name}` : "";
  const timeGreeting =
    hour < 5
      ? t("Hello", "नमस्ते")
      : hour < 12
        ? t("Good morning", "सुप्रभात")
        : hour < 17
          ? t("Good afternoon", "नमस्कार")
          : t("Good evening", "शुभ संध्या");
  const greeting = [
    t(`Hey${address}! How are you doing?`, `नमस्ते${address}! आप कैसे हैं?`),
    t(
      `How are you feeling today${address}?`,
      `आज आप कैसा महसूस कर रहे हैं${address}?`,
    ),
    t(`What's on your mind${address}?`, `आपके मन में क्या है${address}?`),
    t(
      `${timeGreeting}${address}! How's your mood today?`,
      `${timeGreeting}${address}! आज आपका मूड कैसा है?`,
    ),
    t(
      `${timeGreeting}${address}! What would you like to talk about?`,
      `${timeGreeting}${address}! आप किस बारे में बात करना चाहेंगे?`,
    ),
  ][greetingChoice];
  const expanded = !send.isPending && (focused || Boolean(text));
  const term = search.trim().toLocaleLowerCase();
  const matches =
    finding && term
      ? turns.filter((turn) =>
          (turn.text + "\n" + turn.answer).toLocaleLowerCase().includes(term),
        )
      : [];
  const activeMatch = matches[matchIndex % Math.max(matches.length, 1)]?.id;
  useEffect(() => {
    if (!activeMatch) return;
    const offset = offsets.current.get(activeMatch);
    if (offset !== undefined)
      scroll.current?.scrollTo({
        y: Math.max(0, offset - 120),
        animated: !reduced,
      });
  }, [activeMatch, reduced]);

  function newChat() {
    router.setParams({ id: "", fresh: String(Date.now()) });
  }

  const remove = useMutation({
    mutationFn: () =>
      request("/conversations/" + encodeURIComponent(id), "DELETE", z.null()),
    onSuccess: () => {
      if (isPinned) pins.mutation.mutate({ id, pinned: false });
      cache.removeQueries({ queryKey: ["conversation", id], exact: true });
      cache.removeQueries({
        queryKey: ["conversation-share", id],
        exact: true,
      });
      void cache.invalidateQueries({ queryKey: ["history"] });
      newChat();
    },
  });

  function confirmDelete() {
    setMenu(undefined);
    Alert.alert(
      t("Delete this conversation?", "यह बातचीत हटाएँ?"),
      detail.data?.title,
      [
        { text: t("Cancel", "रद्द करें"), style: "cancel" },
        {
          text: t("Delete", "हटाएँ"),
          style: "destructive",
          onPress: () => remove.mutate(),
        },
      ],
    );
  }

  function changeFocus(next: boolean) {
    if (!reduced && !text)
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setFocused(next);
  }

  function openVoice() {
    input.current?.blur();
    setToolsOpen(false);
    speechRequest.current += 1;
    setSpeaking(undefined);
    void Speech.stop().catch(() => {});
    setVoice(true);
  }

  function showNotice(message: string) {
    clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(""), 2200);
  }

  async function readAnswer(turn: ChatTurn) {
    const requestId = ++speechRequest.current;
    const stopping = speaking === turn.id;
    setSpeaking(stopping ? undefined : turn.id);
    function fail() {
      if (speechRequest.current !== requestId) return;
      setSpeaking(undefined);
      showNotice(
        t("Could not read this answer aloud", "उत्तर को पढ़कर सुनाया नहीं जा सका"),
      );
    }
    try {
      await Speech.stop();
      if (stopping || speechRequest.current !== requestId) return;
      // Keep each utterance within Android's input limit, favoring word breaks.
      const chunks =
        turn.answer.match(/[\s\S]{1,1500}(?:\s|$)|[\s\S]{1,1500}/gu) ?? [];
      function speakNext(index: number) {
        if (speechRequest.current !== requestId) return;
        if (index === chunks.length) {
          setSpeaking(undefined);
          return;
        }
        try {
          Speech.speak(chunks[index], {
            language: turn.language === "hi" ? "hi-IN" : "en-IN",
            onDone: () => speakNext(index + 1),
            onStopped: () => {
              if (speechRequest.current === requestId) setSpeaking(undefined);
            },
            onError: fail,
          });
        } catch {
          fail();
        }
      }
      speakNext(0);
    } catch {
      fail();
    }
  }

  const canSend =
    !pending &&
    !remove.isPending &&
    text.trim().length > 0 &&
    text.trim().length <= 2000;
  const tools = (
    <IconButton
      icon={toolsOpen ? "x" : "plus"}
      label={
        toolsOpen
          ? t("Close tools", "विकल्प बंद करें")
          : t("More tools", "अधिक विकल्प")
      }
      selected={toolsOpen}
      onPress={() => setToolsOpen((open) => !open)}
    />
  );
  const microphone = (
    <IconButton
      icon="mic"
      label={t("Dictate a question", "प्रश्न बोलें")}
      onPress={openVoice}
    />
  );
  const question = (
    <TextInput
      ref={input}
      accessibilityLabel={
        id
          ? t("Follow-up question", "अगला प्रश्न")
          : t("Your question", "आपका प्रश्न")
      }
      placeholder={t("Ask Atharv Mitra…", "अथर्व मित्र से पूछें…")}
      placeholderTextColor={colors.muted}
      value={send.isPending ? "" : text}
      onChangeText={setText}
      onFocus={() => changeFocus(true)}
      onBlur={() => changeFocus(false)}
      editable={!pending && !remove.isPending}
      multiline
      maxLength={2000}
      underlineColorAndroid="transparent"
      selectionColor={colors.accent}
      style={[
        styles.question,
        {
          flex: expanded ? undefined : 1,
          color: colors.text,
          textAlign: expanded ? "left" : "center",
        },
      ]}
    />
  );

  return (
    <ChatPopupBoundary.Provider value={composer}>
      <SafeAreaView
        {...drawerTouches}
        edges={["top"]}
        style={{ flex: 1, backgroundColor: colors.background }}
      >
        <Page
          chat
          title={!id && !hasMessages ? greeting : undefined}
          centered={!id && !hasMessages}
          follow={send.isPending ? "pending" : (turns.at(-1)?.id ?? "")}
          scrollRef={scroll}
          onAwayFromBottom={setAway}
          header={
            <>
              <View pointerEvents="box-none" style={styles.header}>
                <View
                  style={[
                    styles.headerGroup,
                    { borderColor: colors.line, backgroundColor: colors.card },
                  ]}
                >
                  <IconButton
                    icon="menu"
                    label={t("Open navigation", "नेविगेशन खोलें")}
                    onPress={openDrawer}
                  />
                </View>
                <View
                  style={[
                    styles.headerGroup,
                    { borderColor: colors.line, backgroundColor: colors.card },
                  ]}
                >
                  <IconButton
                    icon="bar-chart-2"
                    label={t("Voice conversation", "आवाज़ से बातचीत")}
                    onPress={openVoice}
                  />
                  {active && (
                    <IconButton
                      icon="more-vertical"
                      label={t("Chat actions", "बातचीत के विकल्प")}
                      onAnchorPress={setMenu}
                    />
                  )}
                </View>
              </View>
              {finding && (
                <View style={[styles.find, { backgroundColor: colors.card }]}>
                  <TextInput
                    accessibilityLabel={t("Find in chat", "बातचीत में खोजें")}
                    placeholder={t("Find in chat", "बातचीत में खोजें")}
                    placeholderTextColor={colors.muted}
                    autoFocus
                    value={search}
                    onChangeText={(value) => {
                      setSearch(value);
                      setMatchIndex(0);
                    }}
                    style={{
                      flex: 1,
                      minWidth: 60,
                      color: colors.text,
                      padding: 8,
                    }}
                  />
                  {!!term && (
                    <Text
                      accessibilityLiveRegion="polite"
                      style={{ color: colors.muted }}
                    >
                      {matches.length ? (matchIndex % matches.length) + 1 : 0}/
                      {matches.length}
                    </Text>
                  )}
                  <IconButton
                    icon="chevron-up"
                    label={t("Previous match", "पिछला परिणाम")}
                    disabled={matches.length < 2}
                    onPress={() =>
                      setMatchIndex(
                        (index) =>
                          (index + matches.length - 1) % matches.length,
                      )
                    }
                  />
                  <IconButton
                    icon="chevron-down"
                    label={t("Next match", "अगला परिणाम")}
                    disabled={matches.length < 2}
                    onPress={() =>
                      setMatchIndex((index) => (index + 1) % matches.length)
                    }
                  />
                  <IconButton
                    icon="x"
                    label={t("Close search", "खोज बंद करें")}
                    onPress={() => {
                      setFinding(false);
                      setSearch("");
                    }}
                  />
                </View>
              )}
            </>
          }
          floatingAction={
            away && hasMessages ? (
              <LatestMessageButton
                onPress={() =>
                  scroll.current?.scrollToEnd({ animated: !reduced })
                }
              />
            ) : undefined
          }
          footer={
            <>
              {!!notice && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.notice,
                    { backgroundColor: colors.card, borderColor: colors.line },
                  ]}
                >
                  <Text
                    accessibilityLiveRegion="polite"
                    style={{ color: colors.text }}
                  >
                    {notice}
                  </Text>
                </View>
              )}
              {toolsOpen && (
                <View
                  style={{
                    backgroundColor: colors.card,
                    borderRadius: 16,
                    padding: 6,
                  }}
                >
                  <Row>
                    <MenuAction
                      icon="camera"
                      label={t("Image observation", "चित्र अवलोकन")}
                      onPress={() => {
                        setToolsOpen(false);
                        router.push("/reader/image");
                      }}
                    />
                    <MenuAction
                      icon="book-open"
                      label={t("Library", "पुस्तकालय")}
                      onPress={() => {
                        setToolsOpen(false);
                        router.push("/reader/library");
                      }}
                    />
                  </Row>
                </View>
              )}
              <View
                ref={composer}
                collapsable={false}
                style={[
                  styles.composer,
                  !expanded && styles.composerCompact,
                  { backgroundColor: colors.surface, borderColor: colors.line },
                ]}
              >
                {!expanded && tools}
                {question}
                {expanded ? (
                  <View style={styles.composerTools}>
                    {tools}
                    <View style={{ flex: 1 }} />
                    {microphone}
                    <IconButton
                      icon="arrow-up"
                      filled
                      label={t("Send", "भेजें")}
                      disabled={!canSend}
                      onPress={() => {
                        setToolsOpen(false);
                        input.current?.blur();
                        send.mutate(text.trim());
                      }}
                    />
                  </View>
                ) : (
                  microphone
                )}
              </View>
              {!!text && text.trim().length > 2000 && (
                <Body muted>
                  {t(
                    "Shorten your transcript to 2,000 characters.",
                    "अपना पाठ २,००० वर्णों तक छोटा करें।",
                  )}
                </Body>
              )}
              <Text
                style={{
                  color: colors.muted,
                  textAlign: "center",
                  fontSize: 10,
                  alignSelf: "center",
                  backgroundColor: colors.background,
                  borderRadius: 8,
                  paddingHorizontal: 5,
                }}
              >
                {t(
                  "Educational information. Consult a clinician for medical advice.",
                  "शैक्षिक जानकारी। चिकित्सा सलाह के लिए चिकित्सक से संपर्क करें।",
                )}
              </Text>
              <ErrorText
                error={send.error || remove.error || pins.mutation.error}
              />
            </>
          }
        >
          {id && detail.isPending && <ConversationSkeleton />}
          <ErrorText error={detail.error} />
          {detail.isError && (
            <Action
              quiet
              label={t("Retry loading", "फिर लोड करें")}
              onPress={() => void detail.refetch()}
            />
          )}
          {turns.map((turn) => (
            <View
              key={turn.id}
              onLayout={(event) =>
                offsets.current.set(turn.id, event.nativeEvent.layout.y)
              }
              style={
                activeMatch === turn.id
                  ? {
                      borderStartWidth: 2,
                      borderColor: colors.accent,
                      paddingStart: 8,
                    }
                  : undefined
              }
            >
              <Turn
                turn={turn}
                id={id}
                onShare={() => setSharing(true)}
                onNotice={showNotice}
                speaking={speaking === turn.id}
                onRead={() => void readAnswer(turn)}
              />
            </View>
          ))}
          {send.isPending && (
            <View style={{ gap: 16 }}>
              <View
                style={{
                  alignSelf: "flex-end",
                  maxWidth: "82%",
                  borderRadius: 22,
                  paddingHorizontal: 16,
                  paddingVertical: 11,
                  backgroundColor: colors.bubble,
                }}
              >
                <Text
                  style={{ fontSize: 16, lineHeight: 23, color: colors.text }}
                >
                  {send.variables}
                </Text>
              </View>
              <View style={{ gap: 6 }}>
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: "600",
                      color: colors.text,
                    }}
                  >
                    ATHARV-MITRA
                  </Text>
                </View>
                <ThinkingIndicator />
              </View>
            </View>
          )}
        </Page>
        {voice && (
          <ChatPopup
            title={t("Voice conversation", "आवाज़ से बातचीत")}
            close={() => setVoice(false)}
          >
            <VoiceInput
              language={language}
              onTranscript={(value) => {
                setText((draft) =>
                  [draft.trimEnd(), value].filter(Boolean).join(" "),
                );
                setVoice(false);
              }}
              disabled={pending}
            />
          </ChatPopup>
        )}
        <ChatDrawer
          visible={drawer}
          activeId={id}
          pinnedIds={pins.query.data ?? []}
          onDeleted={(deletedId) => {
            if (pins.query.data?.includes(deletedId))
              pins.mutation.mutate({ id: deletedId, pinned: false });
          }}
          onClose={() => setDrawer(false)}
          onNewChat={newChat}
          onSelectChat={(selectedId) => {
            if (selectedId !== id)
              router.setParams({ id: selectedId, fresh: "" });
          }}
          onNavigate={(path, params) =>
            router.push(params ? { pathname: path, params } : path)
          }
        />
        {menu && (
          <AnchoredChatMenu
            anchor={menu}
            align="end"
            close={() => setMenu(undefined)}
          >
            <MenuAction
              icon="edit"
              label={t("New chat", "नई चैट")}
              disabled={send.isPending || remove.isPending}
              onPress={() => {
                setMenu(undefined);
                newChat();
              }}
            />
            <MenuDivider />
            <MenuCaption>{detail.data?.title}</MenuCaption>
            <MenuAction
              icon="share-2"
              label={t("Share", "साझा करें")}
              onPress={() => {
                setMenu(undefined);
                setSharing(true);
              }}
            />
            <MenuAction
              icon={isPinned ? "bookmark" : "flag"}
              label={
                isPinned
                  ? t("Unpin chat", "चैट अनपिन करें")
                  : t("Pin chat", "चैट पिन करें")
              }
              disabled={
                pins.query.isPending ||
                pins.query.isError ||
                pins.mutation.isPending
              }
              onPress={() => {
                setMenu(undefined);
                pins.mutation.mutate(
                  { id, pinned: !isPinned },
                  {
                    onSuccess: () =>
                      showNotice(
                        isPinned
                          ? t("Chat unpinned", "चैट अनपिन की गई")
                          : t("Chat pinned", "चैट पिन की गई"),
                      ),
                  },
                );
              }}
            />
            <MenuAction
              icon="search"
              label={t("Find in chat", "बातचीत में खोजें")}
              onPress={() => {
                setMenu(undefined);
                setFinding(true);
              }}
            />
            <MenuDivider />
            <MenuAction
              icon="trash-2"
              destructive
              label={t("Delete chat", "चैट हटाएँ")}
              disabled={send.isPending || remove.isPending}
              onPress={confirmDelete}
            />
          </AnchoredChatMenu>
        )}
        {sharing && (
          <ConversationShare id={id} close={() => setSharing(false)} />
        )}
      </SafeAreaView>
    </ChatPopupBoundary.Provider>
  );
}
function ConversationShare({ id, close }: { id: string; close: () => void }) {
  const t = useCopy();
  const path = "/conversations/" + encodeURIComponent(id) + "/share";
  const status = useQuery({
    queryKey: ["conversation-share", id],
    queryFn: () => request(path, "GET", shareLinkSchema.nullable()),
  });
  const create = useMutation({
    mutationFn: () => request(path, "POST", shareLinkSchema),
    onSuccess: () => void status.refetch(),
  });
  const revoke = useMutation({
    mutationFn: () => request(path, "DELETE", z.null()),
    onSuccess: () => void status.refetch(),
  });
  const url =
    status.data &&
    (
      process.env.EXPO_PUBLIC_WEB_URL || "https://atharv-mitra.vercel.app"
    ).replace(/\/$/, "") +
      "/#shared/" +
      status.data.token;
  const share = useMutation({
    mutationFn: (link: string) => Share.share({ message: link }),
  });
  const copy = useCopyFeedback(
    t("Could not copy the link.", "लिंक कॉपी नहीं हो सका।"),
  );
  const copied = copy.isSuccess && copy.variables === url;
  return (
    <ChatPopup title={t("Share conversation", "बातचीत साझा करें")} close={close}>
      <View style={{ gap: 10, paddingHorizontal: 12, paddingBottom: 10 }}>
        <>
          <Body muted>
            {t(
              "Anyone with the link can read this snapshot until it expires or you revoke it.",
              "लिंक वाला कोई भी व्यक्ति इसे तब तक पढ़ सकता है जब तक लिंक समाप्त या रद्द न हो जाए।",
            )}
          </Body>
          {status.isFetching && <Loading />}
          {status.isError && (
            <Action
              quiet
              label={t("Retry", "फिर प्रयास करें")}
              onPress={() => void status.refetch()}
            />
          )}
          {status.isSuccess && url && (
            <Row>
              <IconButton
                icon={copied ? "check" : "copy"}
                label={
                  copied
                    ? t("Link copied", "लिंक कॉपी किया")
                    : t("Copy link", "लिंक कॉपी करें")
                }
                disabled={
                  copied ||
                  copy.isPending ||
                  revoke.isPending ||
                  status.isFetching
                }
                onPress={() => copy.mutate(url)}
              />
              <Action
                disabled={
                  revoke.isPending || status.isFetching || share.isPending
                }
                label={t("Share link", "लिंक साझा करें")}
                onPress={() => share.mutate(url)}
              />
              <Action
                quiet
                disabled={revoke.isPending || status.isFetching}
                label={t("Revoke link", "लिंक रद्द करें")}
                onPress={() => revoke.mutate()}
              />
            </Row>
          )}
          {status.isSuccess && !status.data && (
            <Action
              label={t("Create share link", "साझा लिंक बनाएँ")}
              disabled={create.isPending || status.isFetching}
              onPress={() =>
                Alert.alert(
                  t("Share this conversation?", "यह बातचीत साझा करें?"),
                  t(
                    "Check the conversation for personal information before sharing.",
                    "साझा करने से पहले बातचीत में निजी जानकारी जाँचें।",
                  ),
                  [
                    { text: t("Cancel", "रद्द करें"), style: "cancel" },
                    {
                      text: t("Create link", "लिंक बनाएँ"),
                      onPress: () => create.mutate(),
                    },
                  ],
                )
              }
            />
          )}
          <ErrorText
            error={
              status.error ||
              create.error ||
              revoke.error ||
              share.error ||
              copy.error
            }
          />
        </>
      </View>
    </ChatPopup>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 58,
    paddingHorizontal: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerGroup: { flexDirection: "row", borderRadius: 24, borderWidth: 1 },
  find: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8 },
  composer: { padding: 4, borderRadius: 24, borderWidth: 1 },
  composerCompact: { flexDirection: "row", alignItems: "center" },
  composerTools: { flexDirection: "row", alignItems: "center" },
  question: {
    minHeight: 44,
    maxHeight: 112,
    minWidth: 0,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
  },
  jump: {
    alignSelf: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 24,
    elevation: 3,
  },
  notice: {
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
  },
});
