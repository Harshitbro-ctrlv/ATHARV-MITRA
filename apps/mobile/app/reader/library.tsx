import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { searchPassages } from "@atharv/contracts";
import { authorized, apiAddress, useCopy } from "../../src/session";
import { Passage, useBookmarks } from "../../src/library";
import {
  Page,
  Body,
  Action,
  Field,
  Row,
  Loading,
  ErrorText,
} from "../../src/ui";
export default function Library() {
  const t = useCopy(),
    { view } = useLocalSearchParams<{ view?: string }>();
  const [saved, setSaved] = useState(view === "saved"),
    [draft, setDraft] = useState(""),
    [query, setQuery] = useState(""),
    [edition, setEdition] = useState("");
  const bookmarks = useBookmarks(),
    search = useQuery({
      queryKey: ["search", query],
      enabled: !!query,
      queryFn: () =>
        authorized((token) => searchPassages(apiAddress(), query, token)),
    });
  const active = saved ? bookmarks : search;
  const editions = [
    ...new Map(
      (active.data ?? []).map((item) => [item.editionId, item.title]),
    ).entries(),
  ];
  return (
    <Page title={t("Knowledge library", "ज्ञान पुस्तकालय")}>
      <Row>
        <Action
          quiet={saved}
          label={t("Search", "खोजें")}
          onPress={() => {
            setSaved(false);
            setEdition("");
          }}
        />
        <Action
          quiet={!saved}
          label={t("Saved passages", "सहेजे गए अंश")}
          onPress={() => {
            setSaved(true);
            setEdition("");
          }}
        />
      </Row>
      {!saved && (
        <>
          <Field
            label={t("Search approved passages", "स्वीकृत अंश खोजें")}
            value={draft}
            onChangeText={setDraft}
            maxLength={160}
            returnKeyType="search"
            onSubmitEditing={() => {
              setQuery(draft.trim());
              setEdition("");
            }}
          />
          <Action
            disabled={!draft.trim() || search.isFetching}
            label={t("Find passages", "अंश खोजें")}
            onPress={() => {
              setQuery(draft.trim());
              setEdition("");
              if (query === draft.trim()) void search.refetch();
            }}
          />
        </>
      )}
      {active.isFetching && <Loading />}
      <ErrorText error={active.error} />
      {active.isError && (
        <Action
          quiet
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
