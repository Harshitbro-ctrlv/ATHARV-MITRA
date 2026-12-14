import { useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  conversationSummarySchema,
  type ConversationSummary,
} from "@atharv/contracts";
import { z } from "zod";
import { useHistory } from "../../src/library";
import { request, useCopy } from "../../src/session";
import {
  Page,
  Card,
  Body,
  Action,
  Field,
  Row,
  Loading,
  ErrorText,
} from "../../src/ui";
function HistoryItem({ item }: { item: ConversationSummary }) {
  const t = useCopy(),
    cache = useQueryClient(),
    [editing, setEditing] = useState(false),
    [title, setTitle] = useState(item.title);
  const update = useMutation({
    mutationFn: async (action: "rename" | "delete") => {
      const path = "/conversations/" + item.id;
      if (action === "delete") await request(path, "DELETE", z.null());
      else
        await request(path, "PATCH", conversationSummarySchema, {
          title: title.trim(),
        });
    },
    onSuccess: async () => {
      setEditing(false);
      await cache.invalidateQueries({ queryKey: ["history"] });
      await cache.invalidateQueries({ queryKey: ["conversation", item.id] });
    },
  });
  return (
    <Card>
      <Action
        quiet
        label={item.title}
        onPress={() =>
          router.push({ pathname: "/reader/chat", params: { id: item.id } })
        }
      />
      {editing && (
        <Field
          label={t("Conversation title", "बातचीत का शीर्षक")}
          value={title}
          onChangeText={setTitle}
          maxLength={100}
        />
      )}
      <Row>
        <Action
          quiet
          label={
            editing ? t("Save title", "शीर्षक सहेजें") : t("Rename", "नाम बदलें")
          }
          disabled={update.isPending || (editing && !title.trim())}
          onPress={() => (editing ? update.mutate("rename") : setEditing(true))}
        />
        <Action
          quiet
          label={t("Delete", "हटाएँ")}
          disabled={update.isPending}
          onPress={() =>
            Alert.alert(
              t("Delete this conversation?", "यह बातचीत हटाएँ?"),
              item.title,
              [
                { text: t("Cancel", "रद्द करें"), style: "cancel" },
                {
                  text: t("Delete", "हटाएँ"),
                  style: "destructive",
                  onPress: () => update.mutate("delete"),
                },
              ],
            )
          }
        />
      </Row>
      <ErrorText error={update.error} />
    </Card>
  );
}
export default function History() {
  const t = useCopy(),
    query = useHistory();
  const [search, setSearch] = useState("");
  const results = query.data?.filter(({ title }) =>
    title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <Page title={t("Conversation history", "बातचीत का इतिहास")}>
      <Action
        label={t("New conversation", "नई बातचीत")}
        onPress={() =>
          router.dismissTo({
            pathname: "/reader/chat",
            params: { fresh: String(Date.now()) },
          })
        }
      />
      {!!query.data?.length && (
        <Field
          label={t("Search conversations", "बातचीत खोजें")}
          value={search}
          onChangeText={setSearch}
        />
      )}
      {!!query.data?.length && results?.length === 0 && (
        <Body muted>
          {t("No matching conversations.", "कोई मेल खाती बातचीत नहीं मिली।")}
        </Body>
      )}
      {query.isFetching && <Loading />}
      <ErrorText error={query.error} />
      {query.isError && (
        <Action
          quiet
          label={t("Retry", "फिर प्रयास करें")}
          onPress={() => void query.refetch()}
        />
      )}
      {query.data?.length === 0 && (
        <Body>
          {t(
            "Your conversations will appear here.",
            "आपकी बातचीत यहाँ दिखाई देगी।",
          )}
        </Body>
      )}
      {results?.map((item) => (
        <HistoryItem key={item.id} item={item} />
      ))}
    </Page>
  );
}
