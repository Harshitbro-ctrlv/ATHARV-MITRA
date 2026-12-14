import { useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { emptyResultSchema, userProfileSchema } from "@atharv/contracts";
import { request, useSession, useCopy, type Language } from "../../src/session";
import {
  Page,
  Card,
  Heading,
  Body,
  Field,
  Action,
  Row,
  ErrorText,
  useTheme,
  type Theme,
} from "../../src/ui";
export default function Settings() {
  const { profile, setProfile, signOut } = useSession(),
    t = useCopy(),
    { theme, apply } = useTheme();
  const [name, setName] = useState(profile!.name),
    [lang, setLang] = useState<Language>(profile!.preferredLanguage),
    [password, setPassword] = useState("");
  const save = useMutation({
    mutationFn: () =>
      request("/users/me", "PATCH", userProfileSchema, {
        name: name.trim(),
        preferredLanguage: lang,
      }),
    onSuccess: setProfile,
  });
  const appearance = useMutation({ mutationFn: apply }),
    logout = useMutation({ mutationFn: signOut });
  const deletion = useMutation({
    mutationFn: () =>
      request("/users/me", "DELETE", emptyResultSchema, { password }),
    onSettled: () => setPassword(""),
  });
  return (
    <Page title={t("Account settings", "खाता सेटिंग")}>
      <Card>
        <Heading>{t("Reader profile", "पाठक प्रोफ़ाइल")}</Heading>
        <Body muted>{profile!.email}</Body>
        <Field
          label={t("Name", "नाम")}
          value={name}
          onChangeText={setName}
          maxLength={100}
        />
        <Body>{t("Preferred language", "पसंदीदा भाषा")}</Body>
        <Row>
          {(["en", "hi"] as const).map((code) => (
            <Action
              key={code}
              quiet={lang !== code}
              selected={lang === code}
              label={code === "en" ? "English" : "हिन्दी"}
              onPress={() => setLang(code)}
            />
          ))}
        </Row>
        <Action
          disabled={!name.trim() || save.isPending}
          label={t("Save profile", "प्रोफ़ाइल सहेजें")}
          onPress={() => save.mutate()}
        />
        {save.isSuccess && (
          <Body>{t("Profile saved.", "प्रोफ़ाइल सहेजी गई।")}</Body>
        )}
        <ErrorText error={save.error} />
      </Card>
      <Card>
        <Heading>{t("Appearance", "दृश्य")}</Heading>
        <Row>
          {(["system", "light", "dark"] as Theme[]).map((choice) => (
            <Action
              key={choice}
              quiet={theme !== choice}
              selected={theme === choice}
              disabled={appearance.isPending}
              label={
                {
                  system: t("System", "सिस्टम"),
                  light: t("Light", "उज्ज्वल"),
                  dark: t("Dark", "गहरा"),
                }[choice]
              }
              onPress={() => appearance.mutate(choice)}
            />
          ))}
        </Row>
        <ErrorText error={appearance.error} />
      </Card>
      <Card>
        <Heading>{t("Privacy and account", "गोपनीयता और खाता")}</Heading>
        <Action
          quiet
          label={t("Manage conversations", "बातचीत प्रबंधित करें")}
          onPress={() => router.push("/reader/history")}
        />
        <Action
          quiet
          label={t("Manage saved passages", "सहेजे गए अंश प्रबंधित करें")}
          onPress={() =>
            router.push({
              pathname: "/reader/library",
              params: { view: "saved" },
            })
          }
        />
        <Field
          label={t(
            "Confirm password to request account deletion",
            "खाता हटाने का अनुरोध करने के लिए पासवर्ड की पुष्टि करें",
          )}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
        />
        <Action
          quiet
          disabled={!password || deletion.isPending}
          label={t("Request deletion", "खाता हटाने का अनुरोध")}
          onPress={() =>
            Alert.alert(
              t("Request account deletion?", "खाता हटाने का अनुरोध करें?"),
              t(
                "An administrator will review your request.",
                "एक व्यवस्थापक आपके अनुरोध की समीक्षा करेगा।",
              ),
              [
                { text: t("Cancel", "रद्द करें"), style: "cancel" },
                {
                  text: t("Submit request", "अनुरोध भेजें"),
                  style: "destructive",
                  onPress: () => deletion.mutate(),
                },
              ],
            )
          }
        />
        {deletion.isSuccess && (
          <Body>
            {t("Deletion request submitted.", "खाता हटाने का अनुरोध भेजा गया।")}
          </Body>
        )}
        <ErrorText error={deletion.error} />
      </Card>
      <Action
        disabled={logout.isPending}
        label={t("Sign out", "साइन आउट")}
        onPress={() => logout.mutate()}
      />
      <ErrorText error={logout.error} />
    </Page>
  );
}
