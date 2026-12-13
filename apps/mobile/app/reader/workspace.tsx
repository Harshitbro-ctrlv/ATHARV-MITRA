import { router } from "expo-router";
import { useHistory, useBookmarks } from "../../src/library";
import { useSession, useCopy } from "../../src/session";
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
        <Action
          label={t("Start a conversation", "नई बातचीत")}
          onPress={() =>
            router.dismissTo({
              pathname: "/reader/chat",
              params: { fresh: String(Date.now()) },
            })
          }
        />
        <Action
          quiet
          label={t("Explore the library", "पुस्तकालय देखें")}
          onPress={() => router.push("/reader/library")}
        />
        <Action
          quiet
          label={t("Explore an image", "चित्र का अवलोकन")}
          onPress={() => router.push("/reader/image")}
        />
      </Card>
      <Heading>{t("Recent conversations", "हाल की बातचीत")}</Heading>
      {history.isLoading && <Loading />}
      <ErrorText error={history.error} />
      {history.data?.length === 0 && (
        <Body muted>
          {t(
            "Your first question will appear here.",
            "आपका पहला प्रश्न यहाँ दिखाई देगा।",
          )}
        </Body>
      )}
      {history.data?.slice(0, 3).map((item) => (
        <Action
          key={item.id}
          quiet
          label={item.title}
          onPress={() =>
            router.push({ pathname: "/reader/chat", params: { id: item.id } })
          }
        />
      ))}
      <Action
        quiet
        label={t("Conversation history", "बातचीत का इतिहास")}
        onPress={() => router.push("/reader/history")}
      />
      <Heading>{t("Your shelf", "आपकी शेल्फ़")}</Heading>
      <Action
        quiet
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
      <Action
        quiet
        label={t("Account settings", "खाता सेटिंग")}
        onPress={() => router.push("/reader/settings")}
      />
    </Page>
  );
}
