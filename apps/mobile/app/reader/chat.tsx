import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  chatResultSchema,
  conversationDetailSchema,
  emptyResultSchema,
  type ChatTurn,
  type ConversationDetail,
} from "@atharv/contracts";
import { useCopy, useSession, request } from "../../src/session";
import { VoiceInput, Speech } from "../../src/media";
import { Passage } from "../../src/library";
import {
  Page,
  Card,
  Heading,
  Body,
  Action,
  ErrorText,
  Field,
  Row,
  Loading,
} from "../../src/ui";
function Turn({ turn, id }: { turn: ChatTurn; id: string }) {
  const t = useCopy(),
    cache = useQueryClient(),
    [expanded, setExpanded] = useState(false);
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
    <Card>
      <Heading>{t("Your question", "आपका प्रश्न")}</Heading>
      <Body>{turn.text}</Body>
      <Heading>
        {["emergency", "medical"].includes(turn.kind)
          ? t("Safety guidance", "सुरक्षा मार्गदर्शन")
          : t("Reader response", "उत्तर")}
      </Heading>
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
      <ErrorText error={feedback.error || copy.error} />
    </Card>
  );
}
export default function Chat() {
  const t = useCopy(),
    { profile } = useSession(),
    params = useLocalSearchParams<{ id?: string }>(),
    cache = useQueryClient();
  const [id, setId] = useState(params.id || ""),
    [text, setText] = useState(""),
    [voice, setVoice] = useState(false);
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
    <Page title={detail.data?.title ?? t("New conversation", "नई बातचीत")}>
      {detail.isFetching && <Loading />}
      <ErrorText error={detail.error} />
      {detail.isError && (
        <Action
          quiet
          label={t("Retry loading", "फिर लोड करें")}
          onPress={() => void detail.refetch()}
        />
      )}
      {detail.data?.turns.map((turn) => (
        <Turn key={turn.id} turn={turn} id={id} />
      ))}
      <Body muted>
        {t(
          "Ask about the approved source texts. For personal medical advice, contact a qualified clinician.",
          "स्वीकृत स्रोत ग्रंथों के बारे में प्रश्न पूछें। व्यक्तिगत चिकित्सा परामर्श के लिए योग्य चिकित्सक से संपर्क करें।",
        )}
      </Body>
      <Action
        quiet
        label={
          voice
            ? t("Hide voice input", "आवाज़ का विकल्प छिपाएँ")
            : t("Use voice input", "आवाज़ से लिखें")
        }
        onPress={() => setVoice(!voice)}
      />
      {voice && (
        <VoiceInput
          language={language}
          onTranscript={setText}
          disabled={pending}
        />
      )}
      <Field
        label={
          id
            ? t("Follow-up question", "अगला प्रश्न")
            : t("Your question", "आपका प्रश्न")
        }
        value={text}
        onChangeText={setText}
        editable={!send.isPending}
        multiline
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
      <ErrorText error={send.error} />
    </Page>
  );
}
