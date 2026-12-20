import { Linking, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  conversationSummarySchema,
  libraryPassageSchema,
  type LibraryPassage,
} from "@atharv/contracts";
import { z } from "zod";
import { request, useCopy } from "./session";
import { Body, ErrorText, useTheme } from "./ui";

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
  const { colors } = useTheme();
  const t = useCopy();
  const bookmarks = useBookmarks();
  const cache = useQueryClient();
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
    <View
      style={{
        padding: 14,
        gap: 8,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: colors.line,
        backgroundColor: colors.surface,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            style={{
              fontSize: 15,
              fontWeight: "600",
              color: colors.text,
            }}
          >
            {passage.title}
          </Text>
          <Text style={{ fontSize: 12.5, color: colors.muted }}>
            {passage.section ??
              `${t("PDF page", "PDF पृष्ठ")} ${passage.page} · ${passage.editionId}`}{" "}
            · {passage.language}
          </Text>
        </View>
        {!passage.section && !passage.webUrl && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              saved
                ? t("Remove bookmark", "बुकमार्क हटाएँ")
                : t("Save passage", "अंश सहेजें")
            }
            disabled={toggle.isPending || !bookmarks.data}
            onPress={() => toggle.mutate()}
            hitSlop={8}
            style={({ pressed }) => ({
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? colors.background : "transparent",
              opacity: toggle.isPending || !bookmarks.data ? 0.45 : 1,
            })}
          >
            <Ionicons
              name={saved ? "bookmark" : "bookmark-outline"}
              size={18}
              color={saved ? colors.accent : colors.muted}
            />
          </Pressable>
        )}
      </View>

      <Body size={14.5}>{passage.text}</Body>
      {passage.webUrl && (
        <Text
          accessibilityRole="link"
          style={{ color: colors.accent, fontWeight: "600" }}
          onPress={() =>
            void Linking.openURL(passage.webUrl!).catch(() => undefined)
          }
        >
          {t("Open online source", "ऑनलाइन स्रोत खोलें")} ↗
        </Text>
      )}
      {passage.sourceLicense === "CC BY-SA 4.0" && (
        <Text
          accessibilityRole="link"
          style={{ color: colors.accent }}
          onPress={() =>
            void Linking.openURL(
              "https://creativecommons.org/licenses/by-sa/4.0/",
            ).catch(() => undefined)
          }
        >
          CC BY-SA 4.0
        </Text>
      )}
      {!passage.section && (
        <ErrorText error={toggle.error || bookmarks.error} />
      )}
    </View>
  );
}
