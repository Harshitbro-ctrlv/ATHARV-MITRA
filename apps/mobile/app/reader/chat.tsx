import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Share, View, Text, Alert } from "react-native";
import { z } from "zod";
import * as Clipboard from "expo-clipboard";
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
import { VoiceInput, Speech } from "../../src/media";
import { Passage } from "../../src/library";
import {
  Page,
  Heading,
  Body,
  Action,
  ErrorText,
  Field,
  Row,
  Loading,
  useTheme,
} from "../../src/ui";
function Turn({ turn, id }: { turn: ChatTurn; id: string }) {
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
  const copy = useMutation({
    mutationFn: () => Clipboard.setStringAsync(turn.answer),
  });
  const feedback = useMutation({
    mutationFn: (rating: "up" | "down") =>
      request("/feedback", "POST", emptyResultSchema, {
        conversationId: id,
        messageId: turn.id,
        rating,
      }),
    onSuccess: (_, rating) =>
      cache.setQueryData<ConversationDetail>(
        ["conversation", id],
        (prev) =>
          prev && {
            ...prev,
            turns: prev.turns.map((item) =>
              item.id === turn.id ? { ...item, rating } : item,
            ),
          },
      ),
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
      <Speech text={turn.answer} language={turn.language} />
      <Row>
        <Action
          quiet
          label={
            copy.isSuccess
              ? t("Copied", "कॉपी किया")
              : t("Copy answer", "उत्तर कॉपी करें")
          }
          onPress={() => copy.mutate()}
        />
        <Action
          quiet={turn.rating !== "up"}
          disabled={feedback.isPending}
          label={t("Helpful", "सहायक")}
          onPress={() => feedback.mutate("up")}
        />
        <Action
          quiet={turn.rating !== "down"}
          disabled={feedback.isPending}
          label={t("Unhelpful", "असहायक")}
          onPress={() => feedback.mutate("down")}
        />
      </Row>
      <Action
        quiet
        borderless
        label={
          showActions
            ? t("Fewer actions", "कम विकल्प")
            : t("More actions", "अधिक विकल्प")
        }
        onPress={() => setShowActions(!showActions)}
      />
      {showActions && (
        <Row>
          <Action
            quiet
            disabled={updating}
            label={t("Edit question", "प्रश्न बदलें")}
            onPress={() => setEdit(turn.text)}
          />
          <Action
            quiet
            disabled={updating}
            label={t("Regenerate", "नया उत्तर पाएँ")}
            onPress={() => regenerate.mutate(turn.text)}
          />
          <Action
            quiet
            disabled={updating}
            label={t("Branch from here", "यहाँ से नई बातचीत")}
            onPress={() => branch.mutate()}
          />
        </Row>
      )}
      {edit !== null && (
        <>
          <Field
            label={t("Edit question", "प्रश्न बदलें")}
            multiline
            maxLength={2000}
            value={edit}
            onChangeText={setEdit}
            editable={!updating}
          />
          <Row>
            <Action
              label={t("Save and resend", "सहेजें और भेजें")}
              disabled={updating || !edit.trim() || edit.trim() === turn.text}
              onPress={() => regenerate.mutate(edit.trim())}
            />
            <Action
              quiet
              label={t("Cancel", "रद्द करें")}
              disabled={updating}
              onPress={() => setEdit(null)}
            />
          </Row>
        </>
      )}
      <ErrorText
        error={feedback.error || copy.error || regenerate.error || branch.error}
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
  const pending =
    send.isPending || (!!id && (!detail.data || detail.isFetching));
  return (
    <Page
      title={detail.data?.title ?? t("Explore the Atharvaveda", "अथर्ववेद जानें")}
      centered={!id && !voice}
      follow={detail.data?.turns.at(-1)?.id ?? ""}
      footer={
        <>
          <View
            style={{
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.line,
              borderRadius: 24,
              padding: 8,
              gap: 4,
            }}
          >
            <Field
              hideLabel
              placeholder={t("Ask Atharv-Mitra…", "अथर्व-मित्र से पूछें…")}
              label={
                id
                  ? t("Follow-up question", "अगला प्रश्न")
                  : t("Your question", "आपका प्रश्न")
              }
              value={text}
              onChangeText={setText}
              editable={!send.isPending}
              multiline
              style={{ minHeight: 48, maxHeight: 108, borderWidth: 0 }}
              maxLength={2000}
            />
            {text.trim().length > 2000 && (
              <Body>
                {t(
                  "Shorten your transcript to 2,000 characters.",
                  "अपना पाठ २,००० वर्णों तक छोटा करें।",
                )}
              </Body>
            )}
            <Row>
              <Action
                quiet
                label={t("Image", "चित्र")}
                onPress={() => router.push("/reader/image")}
              />
              <Action
                quiet
                label={
                  voice ? t("Hide voice", "आवाज़ छिपाएँ") : t("Voice", "आवाज़")
                }
                onPress={() => setVoice(!voice)}
              />
              <Action
                disabled={pending || !text.trim() || text.trim().length > 2000}
                label={
                  send.isPending
                    ? t("Finding evidence…", "साक्ष्य खोजे जा रहे हैं…")
                    : send.isError
                      ? t("Retry question", "फिर पूछें")
                      : t("Ask question", "प्रश्न पूछें")
                }
                onPress={() => send.mutate(text.trim())}
              />
            </Row>
          </View>
          <Text
            style={{ color: colors.muted, textAlign: "center", fontSize: 12 }}
          >
            {t(
              "Educational information. Consult a clinician for medical advice.",
              "शैक्षिक जानकारी। चिकित्सा सलाह के लिए चिकित्सक से संपर्क करें।",
            )}
          </Text>
          <ErrorText error={send.error} />
        </>
      }
    >
      {detail.isFetching && <Loading />}
      <ErrorText error={detail.error} />
      {detail.isError && (
        <Action
          quiet
          label={t("Retry loading", "फिर लोड करें")}
          onPress={() => void detail.refetch()}
        />
      )}
      {detail.data?.turns.length ? <ConversationShare id={id} /> : null}
      {detail.data?.turns.map((turn) => (
        <Turn key={turn.id} turn={turn} id={id} />
      ))}
      {!id && (
        <>
          <Body muted>
            {t(
              "Ask questions and read the published passages behind the answers.",
              "प्रश्न पूछें और उत्तर के प्रकाशित स्रोत पढ़ें।",
            )}
          </Body>
          <Row>
            <Action
              quiet
              label={t("Water in the hymns", "सूक्तों में जल")}
              onPress={() =>
                setText(
                  t(
                    "How do the hymns describe water?",
                    "सूक्तों में जल का वर्णन कैसे किया गया है?",
                  ),
                )
              }
            />
            <Action
              quiet
              label={t("Words for peace", "शांति के संदर्भ")}
              onPress={() =>
                setText(
                  t(
                    "Which passages speak about peace?",
                    "किन अंशों में शांति का उल्लेख है?",
                  ),
                )
              }
            />
          </Row>
        </>
      )}
      {voice && (
        <VoiceInput
          language={language}
          onTranscript={setText}
          disabled={pending}
        />
      )}
    </Page>
  );
}

function ConversationShare({ id }: { id: string }) {
  const t = useCopy();
  const [open, setOpen] = useState(false);
  const path = "/conversations/" + encodeURIComponent(id) + "/share";
  const status = useQuery({
    queryKey: ["conversation-share", id],
    queryFn: () => request(path, "GET", shareLinkSchema.nullable()),
    enabled: open,
  });
  const create = useMutation({
    mutationFn: () => request(path, "POST", shareLinkSchema),
    onSuccess: () => void status.refetch(),
  });
  const revoke = useMutation({
    mutationFn: () => request(path, "DELETE", z.null()),
    onSuccess: () => void status.refetch(),
  });
  const share = useMutation({
    mutationFn: (token: string) =>
      Share.share({
        message:
          (
            process.env.EXPO_PUBLIC_WEB_URL || "https://atharv-mitra.vercel.app"
          ).replace(/\/$/, "") +
          "/#shared/" +
          token,
      }),
  });
  return (
    <>
      <Action
        quiet
        borderless
        label={
          open
            ? t("Close sharing", "साझा करना बंद करें")
            : t("Share conversation", "बातचीत साझा करें")
        }
        onPress={() => setOpen(!open)}
      />
      {open && (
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
          {status.isSuccess && status.data && (
            <Row>
              <Action
                disabled={
                  revoke.isPending || status.isFetching || share.isPending
                }
                label={t("Share link", "लिंक साझा करें")}
                onPress={() => status.data && share.mutate(status.data.token)}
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
            error={status.error || create.error || revoke.error || share.error}
          />
        </>
      )}
    </>
  );
}
