import { useState } from "react";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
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
  useTheme,
} from "../../src/ui";

function HistoryItem({ item }: { item: ConversationSummary }) {
  const t = useCopy();
  const { colors } = useTheme();
  const cache = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);

  const update = useMutation({
    mutationFn: async (action: "rename" | "delete") => {
      const path = "/conversations/" + item.id;
      if (action === "delete") {
        await request(path, "DELETE", z.null());
      } else {
        await request(path, "PATCH", conversationSummarySchema, {
          title: title.trim(),
        });
      }
    },
    onSuccess: async () => {
      setEditing(false);
      await cache.invalidateQueries({ queryKey: ["history"] });
      await cache.invalidateQueries({ queryKey: ["conversation", item.id] });
    },
  });

  return (
    <Card>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <Pressable
          onPress={() =>
            router.push({ pathname: "/reader/chat", params: { id: item.id } })
          }
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
          }}
        >
          <Ionicons name="chatbubble-outline" size={17} color={colors.muted} />
          <Text
            numberOfLines={2}
            style={{
              flex: 1,
              fontSize: 15.5,
              fontWeight: "500",
              color: colors.text,
            }}
          >
            {item.title}
          </Text>
        </Pressable>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Rename", "नाम बदलें")}
            onPress={() => setEditing((v) => !v)}
            hitSlop={6}
            style={{ padding: 6 }}
          >
            <Ionicons name="pencil-outline" size={17} color={colors.muted} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Delete", "हटाएँ")}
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
            hitSlop={6}
            style={{ padding: 6 }}
          >
            <Ionicons name="trash-outline" size={17} color={colors.error} />
          </Pressable>
        </View>
      </View>

      {editing && (
        <>
          <Field
            label={t("Conversation title", "बातचीत का शीर्षक")}
            value={title}
            onChangeText={setTitle}
            maxLength={100}
          />
          <Row>
            <Action
              compact
              label={t("Save title", "शीर्षक सहेजें")}
              disabled={update.isPending || !title.trim()}
              onPress={() => update.mutate("rename")}
            />
            <Action
              quiet
              compact
              label={t("Cancel", "रद्द करें")}
              disabled={update.isPending}
              onPress={() => {
                setTitle(item.title);
                setEditing(false);
              }}
            />
          </Row>
        </>
      )}

      <ErrorText error={update.error} />
    </Card>
  );
}

export default function History() {
  const t = useCopy();
  const { colors } = useTheme();
  const query = useHistory();
  const [search, setSearch] = useState("");

  const term = search.trim().toLowerCase();
  const items = (query.data ?? []).filter(
    (item) => !term || item.title.toLowerCase().includes(term),
  );

  return (
    <Page title="">
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          backgroundColor: colors.surface,
          borderRadius: 999,
          borderWidth: 1,
          borderColor: colors.line,
          paddingHorizontal: 14,
          height: 44,
        }}
      >
        <Ionicons name="search" size={17} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t("Search conversations…", "बातचीत खोजें…")}
          placeholderTextColor={colors.muted}
          style={{ flex: 1, color: colors.text, fontSize: 15 }}
        />
        {!!search && (
          <Pressable onPress={() => setSearch("")} hitSlop={8}>
            <Ionicons name="close-circle" size={17} color={colors.muted} />
          </Pressable>
        )}
      </View>

      <Action
        label={t("New conversation", "नई बातचीत")}
        onPress={() =>
          router.dismissTo({
            pathname: "/reader/chat",
            params: { fresh: String(Date.now()) },
          })
        }
      />

      {query.isFetching && <Loading />}
      <ErrorText error={query.error} />
      {query.isError && (
        <Action
          quiet
          compact
          label={t("Retry", "फिर प्रयास करें")}
          onPress={() => void query.refetch()}
        />
      )}

      {!query.isFetching && items.length === 0 && (
        <Body muted>
          {term
            ? t("No conversations match your search.", "कोई बातचीत नहीं मिली।")
            : t(
                "Your conversations will appear here.",
                "आपकी बातचीत यहाँ दिखाई देगी।",
              )}
        </Body>
      )}

      {items.map((item) => (
        <HistoryItem key={item.id} item={item} />
      ))}
    </Page>
  );
}
