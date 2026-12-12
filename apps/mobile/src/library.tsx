import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  conversationSummarySchema,
  libraryPassageSchema,
  type LibraryPassage,
} from "@atharv/contracts";
import { z } from "zod";
import { request, useCopy } from "./session";
import { Card, Heading, Body, Action, ErrorText } from "./ui";
export function useHistory() {
  return useQuery({
    queryKey: ["history"],
    queryFn: () =>
      request("/conversations", "GET", conversationSummarySchema.array()),
  });
}
export function useBookmarks() {
  return useQuery({
    queryKey: ["bookmarks"],
    queryFn: () =>
      request("/library/bookmarks", "GET", libraryPassageSchema.array()),
  });
}
export function Passage({ passage }: { passage: LibraryPassage }) {
  const t = useCopy(),
    bookmarks = useBookmarks(),
    cache = useQueryClient();
  const saved = bookmarks.data?.some((item) => item.id === passage.id);
  const toggle = useMutation({
    mutationFn: () =>
      saved
        ? request(
            "/library/bookmarks/" + encodeURIComponent(passage.id),
            "DELETE",
            z.null(),
          )
        : request("/library/bookmarks", "POST", z.null(), {
            passageId: passage.id,
          }),
    onSuccess: () => cache.invalidateQueries({ queryKey: ["bookmarks"] }),
  });
  return (
    <Card>
      <Heading>{passage.title}</Heading>
      <Body muted>
        {t("PDF page", "PDF पृष्ठ")} {passage.page} · {passage.language} ·{" "}
        {passage.editionId}
      </Body>
      <Body>{passage.text}</Body>
      <Action
        quiet
        disabled={toggle.isPending || !bookmarks.data}
        label={
          saved
            ? t("Remove bookmark", "बुकमार्क हटाएँ")
            : t("Save passage", "अंश सहेजें")
        }
        onPress={() => toggle.mutate()}
      />
      <ErrorText error={toggle.error || bookmarks.error} />
    </Card>
  );
}
