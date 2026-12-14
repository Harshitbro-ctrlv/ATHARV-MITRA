import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  Share,
  View,
  Text,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  Linking,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  LayoutAnimation,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";
import * as Clipboard from "expo-clipboard";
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
import { ReaderDrawer } from "../../src/readerDrawer";
import { ChatPopup, IconButton, MenuAction } from "../../src/chatControls";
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
    [showActions, setShowActions] = useState(false),
    [edit, setEdit] = useState<string | null>(null);
  const router = useRouter();
  const turnPath =
    "/conversations/" +
    encodeURIComponent(id) +
    "/turns/" +
    encodeURIComponent(turn.id);
  const regenerate = useMutation({
    mutationFn: (text: string) =>
      request(turnPath, "PATCH", chatResultSchema, { text }),
    onSuccess: (result, text) => {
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
  const copy = useMutation({
    mutationFn: async (part: "prompt" | "answer") => {
      if (
        !(await Clipboard.setStringAsync(
          part === "prompt" ? turn.text : turn.answer,
        ))
      )
        throw new Error(
          t("Could not copy this message.", "संदेश कॉपी नहीं हो सका।"),
        );
    },
    onSuccess: (_, part) =>
      onNotice(
        part === "prompt"
          ? t("Prompt copied", "प्रश्न कॉपी किया")
          : t("Answer copied", "उत्तर कॉपी किया"),
      ),
  });
  const searchWeb = useMutation({
    mutationFn: () =>
      Linking.openURL(
        "https://www.google.com/search?q=" + encodeURIComponent(turn.text),
      ),
  });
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
          maxWidth: "88%",
          borderRadius: 18,
          padding: 12,
          backgroundColor: colors.card,
        }}
      >
        <Body>{turn.text}</Body>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
        <IconButton
          icon={
            copy.isSuccess && copy.variables === "prompt" ? "check" : "copy"
          }
          label={t("Copy prompt", "प्रश्न कॉपी करें")}
          onPress={() => copy.mutate("prompt")}
        />
        <IconButton
          icon="edit-2"
          label={t("Edit prompt", "प्रश्न बदलें")}
          disabled={updating}
          onPress={() => setEdit(turn.text)}
        />
      </View>
      {["emergency", "medical"].includes(turn.kind) && (
        <Heading>{t("Safety guidance", "सुरक्षा मार्गदर्शन")}</Heading>
      )}
      <Body>{turn.answer}</Body>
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
          icon={
            copy.isSuccess && copy.variables === "answer" ? "check" : "copy"
          }
          label={t("Copy answer", "उत्तर कॉपी करें")}
          onPress={() => copy.mutate("answer")}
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
          onPress={() => setShowActions(true)}
        />
      </Row>
      {showActions && (
        <ChatPopup
          title={t("Answer actions", "उत्तर के विकल्प")}
          close={() => setShowActions(false)}
        >
          <MenuAction
            icon="git-branch"
            disabled={updating}
            label={t("Branch in new chat", "नई चैट में आगे बढ़ें")}
            onPress={() => {
              setShowActions(false);
              branch.mutate();
            }}
          />
          <MenuAction
            icon="refresh-cw"
            disabled={updating}
            label={t("Retry", "फिर प्रयास करें")}
            onPress={() => {
              setShowActions(false);
              regenerate.mutate(turn.text);
            }}
          />
          <MenuAction
            icon="globe"
            label={t("Search the web", "वेब पर खोजें")}
            onPress={() => {
              setShowActions(false);
              searchWeb.mutate();
            }}
          />
        </ChatPopup>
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
              <View style={{ flex: 1 }} />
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
                  onPress={() => regenerate.mutate(edit.trim())}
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
          copy.error ||
          (!edit && regenerate.error) ||
          branch.error ||
          searchWeb.error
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
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [finding, setFinding] = useState(false);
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
  const offsets = useRef(new Map<string, number>());
  const reduced = useReducedMotion();
  const pending = send.isPending || (!!id && !detail.data);
  const turns = detail.data?.turns ?? [];
  const active = turns.length > 0;
  const expanded = focused || Boolean(text);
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
      scroll.current?.scrollTo({ y: offset, animated: !reduced });
  }, [activeMatch, reduced]);

  function newChat() {
    router.setParams({ id: "", fresh: String(Date.now()) });
  }

  const remove = useMutation({
    mutationFn: () =>
      request("/conversations/" + encodeURIComponent(id), "DELETE", z.null()),
    onSuccess: () => {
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
    setMenu(false);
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
  const image = (
    <IconButton
      icon="plus"
      label={t("Add image", "चित्र जोड़ें")}
      onPress={() => router.push("/reader/image")}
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
      value={text}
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
    <SafeAreaView
      edges={["top"]}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <View style={[styles.header, { borderColor: colors.line }]}>
        <View
          style={[
            styles.headerGroup,
            { borderColor: colors.line, backgroundColor: colors.card },
          ]}
        >
          <IconButton
            icon="menu"
            label={t("Open navigation", "नेविगेशन खोलें")}
            onPress={() => setDrawer(true)}
          />
        </View>
        <View pointerEvents="none" style={styles.headerTitle}>
          <Text style={{ color: colors.text, fontSize: 16, fontWeight: "700" }}>
            {t("Chat", "बातचीत")}
          </Text>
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
              onPress={() => setMenu(true)}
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
            style={{ flex: 1, minWidth: 60, color: colors.text, padding: 8 }}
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
                (index) => (index + matches.length - 1) % matches.length,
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
      <Page
        chat
        title={
          detail.data?.title ??
          (id
            ? undefined
            : t(
                "Ayurveda for everyday wellbeing",
                "रोज़मर्रा की सेहत के लिए आयुर्वेद",
              ))
        }
        centered={!id}
        follow={turns.at(-1)?.id ?? ""}
        scrollRef={scroll}
        onAwayFromBottom={setAway}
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
            {away && active && (
              <View
                style={[
                  styles.jump,
                  { backgroundColor: colors.card, borderColor: colors.line },
                ]}
              >
                <IconButton
                  icon="arrow-down"
                  label={t("Jump to latest message", "नवीनतम संदेश पर जाएँ")}
                  onPress={() =>
                    scroll.current?.scrollToEnd({ animated: !reduced })
                  }
                />
              </View>
            )}
            <View
              style={[
                styles.composer,
                !expanded && styles.composerCompact,
                { backgroundColor: colors.card, borderColor: colors.line },
              ]}
            >
              {!expanded && image}
              {question}
              {expanded ? (
                <View style={styles.composerTools}>
                  {image}
                  <View style={{ flex: 1 }} />
                  {microphone}
                  <IconButton
                    icon="arrow-up"
                    filled
                    label={t("Send", "भेजें")}
                    disabled={!canSend}
                    onPress={() => send.mutate(text.trim())}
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
            {send.isPending && <Loading />}
            <Text
              style={{ color: colors.muted, textAlign: "center", fontSize: 11 }}
            >
              {t(
                "Educational information. Consult a clinician for medical advice.",
                "शैक्षिक जानकारी। चिकित्सा सलाह के लिए चिकित्सक से संपर्क करें।",
              )}
            </Text>
            <ErrorText error={send.error || remove.error} />
          </>
        }
      >
        {id && detail.isPending && <Loading />}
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
        {!id && (
          <>
            <Text
              style={{
                color: colors.muted,
                textAlign: "center",
                fontSize: 15,
                lineHeight: 23,
              }}
            >
              {t(
                "Ask about everyday wellbeing and explore the published Vedic sources.",
                "रोज़मर्रा की सेहत पर सवाल पूछें और प्रकाशित वैदिक स्रोत पढ़ें।",
              )}
            </Text>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                justifyContent: "center",
              }}
            >
              <Action
                quiet
                label={t("Water in the hymns", "सूक्तों में जल")}
                onPress={() => {
                  setText(
                    t(
                      "How do the hymns describe water?",
                      "सूक्तों में जल का वर्णन कैसे किया गया है?",
                    ),
                  );
                  input.current?.focus();
                }}
              />
              <Action
                quiet
                label={t("Words for peace", "शांति के संदर्भ")}
                onPress={() => {
                  setText(
                    t(
                      "Which passages speak about peace?",
                      "किन अंशों में शांति का उल्लेख है?",
                    ),
                  );
                  input.current?.focus();
                }}
              />
            </View>
          </>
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
              setText(value);
              setVoice(false);
            }}
            disabled={pending}
          />
        </ChatPopup>
      )}
      {drawer && (
        <ReaderDrawer
          reduced={reduced}
          dismiss={() => setDrawer(false)}
          activeChat={active}
          conversationId={id}
        />
      )}
      {menu && (
        <ChatPopup
          top
          title={t("Chat actions", "बातचीत के विकल्प")}
          close={() => setMenu(false)}
        >
          <MenuAction
            icon="plus"
            label={t("New chat", "नई चैट")}
            disabled={send.isPending || remove.isPending}
            onPress={() => {
              setMenu(false);
              newChat();
            }}
          />
          <MenuAction
            icon="share-2"
            label={t("Share", "साझा करें")}
            onPress={() => {
              setMenu(false);
              setSharing(true);
            }}
          />
          <MenuAction
            icon="trash-2"
            label={t("Delete chat", "चैट हटाएँ")}
            disabled={send.isPending || remove.isPending}
            onPress={confirmDelete}
          />
          <MenuAction
            icon="search"
            label={t("Find in chat", "बातचीत में खोजें")}
            onPress={() => {
              setMenu(false);
              setFinding(true);
            }}
          />
        </ChatPopup>
      )}
      {sharing && <ConversationShare id={id} close={() => setSharing(false)} />}
    </SafeAreaView>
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
  const copy = useMutation({
    mutationFn: async (link: string) => {
      if (!(await Clipboard.setStringAsync(link)))
        throw new Error(t("Could not copy the link.", "लिंक कॉपी नहीं हो सका।"));
    },
  });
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
              <Action
                quiet
                label={
                  copy.isSuccess && copy.variables === url
                    ? t("Link copied", "लिंक कॉपी किया")
                    : t("Copy link", "लिंक कॉपी करें")
                }
                disabled={
                  copy.isPending || revoke.isPending || status.isFetching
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
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerGroup: { flexDirection: "row", borderRadius: 24, borderWidth: 1 },
  headerTitle: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "center",
    alignItems: "center",
  },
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
  jump: { alignSelf: "center", borderWidth: 1, borderRadius: 24 },
  notice: {
    position: "absolute",
    alignSelf: "center",
    bottom: "100%",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 16,
    borderWidth: 1,
    zIndex: 1,
  },
});
