import { useState } from "react";
import { Image, Switch } from "react-native";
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
  Row,
  Heading,
  Loading,
  Card,
} from "../../src/ui";
export default function ImageReader() {
  const { profile } = useSession(),
    t = useCopy(),
    status = useMediaStatus();
  const [photo, setPhoto] = useState<{ uri: string; type: string } | null>(
      null,
    ),
    [consent, setConsent] = useState(false),
    [context, setContext] = useState("");
  const analyze = useMutation({
    mutationFn: async () => {
      if (!consent || !photo)
        throw new Error(
          t("Select an image and confirm consent.", "चित्र चुनें और सहमति दें।"),
        );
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
      if (camera && !(await Picker.requestCameraPermissionsAsync()).granted)
        throw new Error(
          t(
            "Allow camera access in Android settings or choose a photo from the library.",
            "Android सेटिंग में कैमरा अनुमति दें या फ़ोटो लाइब्रेरी से चित्र चुनें।",
          ),
        );
      const options: Picker.ImagePickerOptions = {
        mediaTypes: ["images"],
        quality: 0.75,
        allowsEditing: false,
      };
      const result = camera
        ? await Picker.launchCameraAsync(options)
        : await Picker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0],
        file = new File(asset.uri),
        type = file.type || asset.mimeType;
      if (type !== "image/jpeg" && type !== "image/png")
        throw new Error(
          t("Choose a JPEG or PNG image.", "JPEG या PNG चित्र चुनें।"),
        );
      if (!file.size || file.size > mediaByteLimit)
        throw new Error(
          t("Choose a nonempty image up to 4 MiB.", "4 MiB तक का चित्र चुनें।"),
        );
      setPhoto({ uri: asset.uri, type });
      setContext("");
      setConsent(false);
      analyze.reset();
    },
  });
  return (
    <Page title={t("Image observation", "चित्र का अवलोकन")}>
      <Body muted>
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
      {!status.isError && status.data?.vision === false && (
        <Body>
          {t("The vision provider is unavailable.", "चित्र सेवा उपलब्ध नहीं है।")}
        </Body>
      )}
      <Row>
        <Action
          quiet
          label={t("Photo library", "फ़ोटो लाइब्रेरी")}
          disabled={pick.isPending || analyze.isPending}
          onPress={() => pick.mutate(false)}
        />
        <Action
          quiet
          label={t("Camera", "कैमरा")}
          disabled={pick.isPending || analyze.isPending}
          onPress={() => pick.mutate(true)}
        />
      </Row>
      <ErrorText error={pick.error} />
      {photo && (
        <Card>
          <Image
            accessibilityLabel={t("Selected photo", "चुना गया चित्र")}
            source={{ uri: photo.uri }}
            resizeMode="contain"
            style={{ height: 220, width: "100%" }}
          />
          <Action
            quiet
            label={t("Remove image", "चित्र हटाएँ")}
            disabled={analyze.isPending}
            onPress={() => {
              setPhoto(null);
              setConsent(false);
              setContext("");
              analyze.reset();
            }}
          />
          <Field
            label={t("Optional context", "वैकल्पिक संदर्भ")}
            value={context}
            onChangeText={setContext}
            maxLength={300}
            editable={!analyze.isPending}
          />
          <Body>
            {t(
              "I agree to send this image and its context to the configured vision provider.",
              "मैं इस चित्र और इसके संदर्भ को चित्र सेवा को भेजने की सहमति देता/देती हूँ।",
            )}
          </Body>
          <Switch
            accessibilityLabel={t("Consent to send image", "चित्र भेजने की सहमति")}
            value={consent}
            onValueChange={setConsent}
            disabled={analyze.isPending}
          />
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
          <Body muted>{analyze.data.guidance}</Body>
        </Card>
      )}
    </Page>
  );
}
