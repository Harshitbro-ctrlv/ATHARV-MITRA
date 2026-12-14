import { useState } from "react";
import { Image, Pressable, Switch, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { File } from "expo-file-system";
import * as Picker from "expo-image-picker";
import { useMutation } from "@tanstack/react-query";
import { observationSchema, mediaByteLimit } from "@atharv/contracts";
import { upload, useMediaStatus } from "../../src/media";
import { useSession, useCopy } from "../../src/session";
import {
  Page,
  Body,
  Action,
  ErrorText,
  Field,
  Heading,
  Loading,
  Card,
  useTheme,
} from "../../src/ui";

export default function ImageReader() {
  const { profile } = useSession();
  const { colors } = useTheme();
  const t = useCopy();
  const status = useMediaStatus();

  const [photo, setPhoto] = useState<{ uri: string; type: string } | null>(
    null,
  );
  const [consent, setConsent] = useState(false);
  const [context, setContext] = useState("");

  const analyze = useMutation({
    mutationFn: async () => {
      if (!consent || !photo) {
        throw new Error("Select an image and confirm consent.");
      }
      return upload(
        new File(photo.uri),
        "/vision/analyze?language=" + profile!.preferredLanguage,
        photo.type,
        observationSchema,
        context,
      );
    },
  });

  const pick = useMutation({
    mutationFn: async (camera: boolean) => {
      if (camera && !(await Picker.requestCameraPermissionsAsync()).granted) {
        throw new Error("Camera permission is required to take a photo.");
      }
      const options: Picker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.75,
        allowsEditing: false,
      };
      const result = camera
        ? await Picker.launchCameraAsync(options)
        : await Picker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0];
      const file = new File(asset.uri);
      const type = file.type || asset.mimeType;
      if (type !== "image/jpeg" && type !== "image/png") {
        throw new Error("Choose a JPEG or PNG image.");
      }
      if (!file.size || file.size > mediaByteLimit) {
        throw new Error("Choose an image under 4 MiB.");
      }
      setPhoto({ uri: asset.uri, type });
      setContext("");
      setConsent(false);
      analyze.reset();
    },
  });

  return (
    <Page title="">
      <Body muted size={14.5}>
        {t(
          "Request a description of visible features. For a medical concern, consult a qualified clinician.",
          "दिखाई देने वाली विशेषताओं का वर्णन पाएँ। चिकित्सा संबंधी चिंता के लिए योग्य चिकित्सक से संपर्क करें।",
        )}
      </Body>

      {status.isFetching && <Loading />}
      <ErrorText error={status.error} />
      {status.isError && (
        <Action
          quiet
          label={t("Retry service check", "सेवा फिर जाँचें")}
          onPress={() => void status.refetch()}
        />
      )}
      {status.data?.vision === false && (
        <Card>
          <Body muted>
            {t("The vision provider is unavailable.", "चित्र सेवा उपलब्ध नहीं है।")}
          </Body>
        </Card>
      )}

      <View style={{ flexDirection: "row", gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          disabled={pick.isPending || analyze.isPending}
          onPress={() => pick.mutate(false)}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingVertical: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            opacity:
              pick.isPending || analyze.isPending ? 0.5 : pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="images-outline" size={19} color={colors.text} />
          <Text
            style={{ fontSize: 14.5, fontWeight: "600", color: colors.text }}
          >
            {t("Photo library", "फ़ोटो लाइब्रेरी")}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          disabled={pick.isPending || analyze.isPending}
          onPress={() => pick.mutate(true)}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            paddingVertical: 14,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.surface,
            opacity:
              pick.isPending || analyze.isPending ? 0.5 : pressed ? 0.8 : 1,
          })}
        >
          <Ionicons name="camera-outline" size={19} color={colors.text} />
          <Text
            style={{ fontSize: 14.5, fontWeight: "600", color: colors.text }}
          >
            {t("Camera", "कैमरा")}
          </Text>
        </Pressable>
      </View>

      <ErrorText error={pick.error} />

      {photo && (
        <Card>
          <View style={{ position: "relative" }}>
            <Image
              accessibilityLabel={t("Selected photo", "चुना गया चित्र")}
              source={{ uri: photo.uri }}
              resizeMode="contain"
              style={{
                height: 220,
                width: "100%",
                borderRadius: 12,
                backgroundColor: colors.surface,
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Remove image", "चित्र हटाएँ")}
              disabled={analyze.isPending}
              onPress={() => {
                setPhoto(null);
                setConsent(false);
                setContext("");
                analyze.reset();
              }}
              style={{
                position: "absolute",
                top: 8,
                right: 8,
                width: 30,
                height: 30,
                borderRadius: 15,
                backgroundColor: colors.overlay,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="close" size={17} color="#FFFFFF" />
            </Pressable>
          </View>

          <Field
            label={t("Optional context", "वैकल्पिक संदर्भ")}
            placeholder={t(
              "Add a brief note about this image",
              "इस चित्र के बारे में संक्षिप्त टिप्पणी जोड़ें",
            )}
            value={context}
            onChangeText={setContext}
            maxLength={300}
            editable={!analyze.isPending}
          />

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              paddingVertical: 4,
            }}
          >
            <Text
              style={{
                flex: 1,
                fontSize: 13.5,
                lineHeight: 19,
                color: colors.muted,
              }}
            >
              {t(
                "I agree to send this image and its context to the configured vision provider.",
                "मैं इस चित्र और इसके संदर्भ को चित्र सेवा को भेजने की सहमति देता/देती हूँ।",
              )}
            </Text>
            <Switch
              accessibilityLabel={t(
                "Consent to send image",
                "चित्र भेजने की सहमति",
              )}
              value={consent}
              onValueChange={setConsent}
              disabled={analyze.isPending}
              trackColor={{ false: colors.line, true: colors.accent }}
            />
          </View>

          <Action
            label={
              analyze.isPending
                ? t("Analyzing…", "विश्लेषण जारी…")
                : t("Analyze image", "चित्र का विश्लेषण करें")
            }
            disabled={
              !consent ||
              status.isError ||
              !status.data?.vision ||
              analyze.isPending ||
              pick.isPending
            }
            onPress={() => analyze.mutate()}
          />
        </Card>
      )}

      <ErrorText error={analyze.error} />

      {analyze.data && (
        <Card>
          <Heading>{t("Visual observation", "दृश्य अवलोकन")}</Heading>
          <Body>{analyze.data.observation}</Body>
          <Body muted size={14}>
            {analyze.data.guidance}
          </Body>
        </Card>
      )}
    </Page>
  );
}
