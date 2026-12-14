import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { searchPassages } from "@atharv/contracts";
import { authorized, apiAddress, useCopy } from "../../src/session";
import { Passage, useBookmarks } from "../../src/library";
import {
  Page,
  Body,
  Action,
  Row,
  Loading,
  ErrorText,
  SegmentedControl,
  useTheme,
} from "../../src/ui";

export default function Library() {
  const t = useCopy();
  const { colors } = useTheme();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const [tab, setTab] = useState<"search" | "saved">(
    view === "saved" ? "saved" : "search",
  );
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");
  const [edition, setEdition] = useState("");

  const bookmarks = useBookmarks();
  const search = useQuery({
    queryKey: ["search", query],
    enabled: !!query,
    queryFn: () =>
      authorized((token) => searchPassages(apiAddress(), query, token)),
  });

  const saved = tab === "saved";
  const active = saved ? bookmarks : search;
  const editions = [
    ...new Map(
      (active.data ?? []).map((item) => [item.editionId, item.title]),
    ).entries(),
  ];

  function runSearch() {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setQuery(trimmed);
    setEdition("");
    if (query === trimmed) void search.refetch();
  }

  return (
    <Page title="">
      <SegmentedControl
        value={tab}
        onChange={(next) => {
          setTab(next);
          setEdition("");
        }}
        options={[
          { value: "search", label: t("Search", "खोजें") },
          { value: "saved", label: t("Saved passages", "सहेजे गए अंश") },
        ]}
      />

      {!saved && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: colors.surface,
            borderRadius: 999,
            borderWidth: 1,
            borderColor: colors.line,
            paddingLeft: 14,
            paddingRight: 6,
            paddingVertical: 5,
          }}
        >
          <Ionicons name="search" size={18} color={colors.muted} />
          <TextInput
            accessibilityLabel={t("Search approved passages", "स्वीकृत अंश खोजें")}
            placeholder={t("Search approved passages…", "स्वीकृत अंश खोजें…")}
            placeholderTextColor={colors.muted}
            value={draft}
            onChangeText={setDraft}
            maxLength={160}
            returnKeyType="search"
            onSubmitEditing={runSearch}
            style={{
              flex: 1,
              color: colors.text,
              fontSize: 15,
              paddingVertical: 6,
            }}
          />
          <Pressable
            accessibilityRole="button"
            disabled={!draft.trim() || search.isFetching}
            onPress={runSearch}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor:
                draft.trim() && !search.isFetching
                  ? colors.action
                  : colors.line,
            }}
          >
            <Ionicons
              name="arrow-forward"
              size={17}
              color={
                draft.trim() && !search.isFetching
                  ? colors.actionText
                  : colors.muted
              }
            />
          </Pressable>
        </View>
      )}

      {active.isFetching && <Loading />}
      <ErrorText error={active.error} />
      {active.isError && (
        <Action
          quiet
          compact
          label={t("Retry", "फिर प्रयास करें")}
          onPress={() => void active.refetch()}
        />
      )}

      {editions.length > 1 && (
        <Row>
          {[["", t("All editions", "सभी संस्करण")], ...editions].map(
            ([id, title]) => (
              <Action
                key={id}
                compact
                label={title}
                quiet={edition !== id}
                onPress={() => setEdition(id)}
              />
            ),
          )}
        </Row>
      )}

      {active.data?.length === 0 && (
        <Body muted>
          {saved
            ? t("No saved passages yet.", "अभी कोई अंश सहेजा नहीं गया है।")
            : t(
                "No passages matched this search.",
                "इस खोज के लिए कोई अंश नहीं मिला।",
              )}
        </Body>
      )}

      {active.data
        ?.filter((item) => !edition || item.editionId === edition)
        .map((item) => (
          <Passage key={item.id} passage={item} />
        ))}
    </Page>
  );
}
