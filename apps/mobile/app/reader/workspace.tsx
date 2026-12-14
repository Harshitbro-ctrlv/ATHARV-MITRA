import { router } from "expo-router";
import { useHistory, useBookmarks } from "../../src/library";
import { useSession, useCopy } from "../../src/session";
import { MenuAction } from "../../src/chatControls";
import {
  Page,
  Card,
  Heading,
  Body,
  Action,
  ErrorText,
  Loading,
} from "../../src/ui";
export default function Dashboard() {
  const { profile } = useSession(),
    t = useCopy(),
    history = useHistory(),
    saved = useBookmarks();
  return (
    <Page title={t("Welcome, ", "स्वागत है, ") + profile?.name}>
      <Card>
        <Heading>{t("Your reading room", "आपका अध्ययन कक्ष")}</Heading>
        <Body>
          {t(
            "Ask about the Atharvaveda and follow each citation back to its source passage.",
            "अथर्ववेद पर प्रश्न पूछें और संदर्भ से मूल अंश पढ़ें।",
          )}
        </Body>
        <MenuAction
          icon="edit"
          label={t("New chat", "नई बातचीत")}
          onPress={() =>
            router.dismissTo({
              pathname: "/reader/chat",
              params: { fresh: String(Date.now()) },
            })
          }
        />
        <MenuAction
          icon="book-open"
          label={t("Explore the library", "पुस्तकालय देखें")}
          onPress={() => router.push("/reader/library")}
        />
        <MenuAction
          icon="image"
          label={t("Explore an image", "चित्र का अवलोकन")}
          onPress={() => router.push("/reader/image")}
        />
      </Card>
      <Heading>{t("Recent conversations", "हाल की बातचीत")}</Heading>
      {history.isLoading && <Loading />}
      <ErrorText error={history.error} />
      {history.isError && (
        <Action
          quiet
          label={t("Retry loading chats", "बातचीत फिर लोड करें")}
          onPress={() => void history.refetch()}
        />
      )}
      {history.data?.length === 0 && (
        <Body muted>
          {t(
            "Your first question will appear here.",
            "आपका पहला प्रश्न यहाँ दिखाई देगा।",
          )}
        </Body>
      )}
      {history.data?.slice(0, 3).map((item) => (
        <MenuAction
          key={item.id}
          icon="message-square"
          label={item.title}
          onPress={() =>
            router.push({ pathname: "/reader/chat", params: { id: item.id } })
          }
        />
      ))}
      <MenuAction
        icon="clock"
        label={t("Conversation history", "बातचीत का इतिहास")}
        onPress={() => router.push("/reader/history")}
      />
      <Heading>{t("Your shelf", "आपकी शेल्फ़")}</Heading>
      <MenuAction
        icon="bookmark"
        label={
          t("Saved passages", "सहेजे गए अंश") +
          (saved.data ? ` (${saved.data.length})` : "")
        }
        onPress={() =>
          router.push({
            pathname: "/reader/library",
            params: { view: "saved" },
          })
        }
      />
      <MenuAction
        icon="settings"
        label={t("Account settings", "खाता सेटिंग")}
        onPress={() => router.push("/reader/settings")}
      />
    </Page>
  );
}
