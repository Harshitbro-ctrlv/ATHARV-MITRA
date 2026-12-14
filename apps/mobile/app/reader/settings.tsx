import { useState } from "react";
import { Alert, View } from "react-native";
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
  ErrorText,
  SegmentedControl,
  useTheme,
  type Theme,
} from "../../src/ui";

export default function Settings() {
  const { profile, setProfile, signOut } = useSession();
  const t = useCopy();
  const { theme, apply } = useTheme();
  const [name, setName] = useState(profile!.name);
  const [lang, setLang] = useState<Language>(profile!.preferredLanguage);
  const [password, setPassword] = useState("");

  const save = useMutation({
    mutationFn: () =>
      request("/users/me", "PATCH", userProfileSchema, {
        name: name.trim(),
        preferredLanguage: lang,
      }),
    onSuccess: setProfile,
  });

  const appearance = useMutation({ mutationFn: apply });
  const logout = useMutation({ mutationFn: signOut });

  const deletion = useMutation({
    mutationFn: () =>
      request("/users/me", "DELETE", emptyResultSchema, { password }),
    onSettled: () => setPassword(""),
  });

  return (
    <Page title="">
      <Card>
        <Heading>{t("Reader profile", "पाठक प्रोफ़ाइल")}</Heading>
        <Body muted size={14}>
          {profile!.email}
        </Body>
        <Field
          label={t("Name", "नाम")}
          value={name}
          onChangeText={setName}
          maxLength={100}
        />
        <View style={{ gap: 6 }}>
          <Body muted size={13}>
            {t("Preferred language", "पसंदीदा भाषा")}
          </Body>
          <SegmentedControl
            value={lang}
            onChange={setLang}
            options={[
              { value: "en", label: "English" },
              { value: "hi", label: "हिन्दी" },
            ]}
          />
        </View>
        <Action
          disabled={!name.trim() || save.isPending}
          label={
            save.isPending
              ? t("Saving…", "सहेजा जा रहा है…")
              : t("Save profile", "प्रोफ़ाइल सहेजें")
          }
          onPress={() => save.mutate()}
        />
        {save.isSuccess && (
          <Body size={14}>{t("Profile saved.", "प्रोफ़ाइल सहेजी गई।")}</Body>
        )}
        <ErrorText error={save.error} />
      </Card>

      <Card>
        <Heading>{t("Appearance", "दृश्य")}</Heading>
        <SegmentedControl<Theme>
          value={theme}
          onChange={(choice) => appearance.mutate(choice)}
          options={[
            { value: "system", label: t("System", "सिस्टम") },
            { value: "light", label: t("Light", "उज्ज्वल") },
            { value: "dark", label: t("Dark", "गहरा") },
          ]}
        />
        <ErrorText error={appearance.error} />
      </Card>

      <Card>
        <Heading>{t("Data and account", "डेटा और खाता")}</Heading>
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
          destructive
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
          <Body size={14}>
            {t("Deletion request submitted.", "खाता हटाने का अनुरोध भेजा गया।")}
          </Body>
        )}
        <ErrorText error={deletion.error} />
      </Card>

      <Action
        quiet
        disabled={logout.isPending}
        label={t("Sign out", "साइन आउट")}
        onPress={() => logout.mutate()}
      />
      <ErrorText error={logout.error} />
    </Page>
  );
}
