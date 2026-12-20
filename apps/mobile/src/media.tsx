import { useEffect, useRef, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  RecordingPresets,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  setAudioModeAsync,
  requestRecordingPermissionsAsync,
} from "expo-audio";
import { File, Paths } from "expo-file-system";
import { fetch as nativeFetch } from "expo/fetch";
import {
  ApiError,
  errorSchema,
  mediaByteLimit,
  mediaStatusSchema,
  transcriptSchema,
} from "@atharv/contracts";
import { z } from "zod";
import {
  apiAddress,
  authorized,
  request,
  useCopy,
  type Language,
} from "./session";
import { Action, Body, Card, ErrorText, Row } from "./ui";
export function useMediaStatus() {
  return useQuery({
    queryKey: ["media"],
    queryFn: () => request("/media/status", "GET", mediaStatusSchema),
  });
}
export async function mediaPost(
  path: string,
  contentType: string,
  body: ArrayBuffer | string,
  headers: Record<string, string> = {},
) {
  return authorized(async (token) => {
    const controller = new AbortController(),
      timeout = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await nativeFetch(apiAddress() + path, {
        method: "POST",
        headers: {
          "Content-Type": contentType,
          Authorization: "Bearer " + token,
          ...headers,
        },
        body,
        signal: controller.signal,
      });
      if (!response.ok) {
        const error = errorSchema.safeParse(
          await response.json().catch(() => null),
        );
        throw new ApiError(
          response.status,
          error.success ? error.data.error.message : "Media request failed.",
        );
      }
      // Consume the streamed body before clearing the deadline.
      return contentType === "application/json"
        ? new Uint8Array(await response.arrayBuffer())
        : ((await response.json()) as unknown);
    } finally {
      clearTimeout(timeout);
    }
  });
}
export async function upload<T>(
  file: File,
  path: string,
  contentType: string,
  schema: z.ZodType<T>,
  context?: string,
) {
  if (file.size < 1 || file.size > mediaByteLimit)
    throw new Error("Choose a file between 1 byte and 4 MiB.");
  const headers: Record<string, string> = { "X-Media-Consent": "true" };
  if (context?.trim())
    headers["X-Media-Context"] = encodeURIComponent(context.trim());
  const result = await mediaPost(
    path,
    contentType,
    await file.arrayBuffer(),
    headers,
  );
  return z.object({ success: z.literal(true), data: schema }).parse(result)
    .data;
}
function discard(file: File | null) {
  if (file?.exists) file.delete();
}
export function VoiceInput({
  language,
  onTranscript,
  disabled,
}: {
  language: Language;
  onTranscript: (text: string) => void;
  disabled: boolean;
}) {
  const t = useCopy(),
    status = useMediaStatus(),
    recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY),
    state = useAudioRecorderState(recorder);
  const [clip, setClip] = useState<File | null>(null),
    current = useRef<File | null>(null),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      discard(current.current);
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    };
  }, []);
  const capture = useMutation({
    mutationFn: async () => {
      if (recorder.isRecording) {
        try {
          await recorder.stop();
        } finally {
          await setAudioModeAsync({ allowsRecording: false });
        }
        if (!recorder.uri) throw new Error("The recording is unavailable.");
        const file = new File(recorder.uri);
        if (!live.current) {
          discard(file);
          return;
        }
        current.current = file;
        setClip(file);
        return;
      }
      if (!(await requestRecordingPermissionsAsync()).granted)
        throw new Error(
          "Microphone permission is required to record a question.",
        );
      if (!live.current) return;
      let started = false;
      try {
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        if (!live.current) return;
        await recorder.prepareToRecordAsync();
        if (!live.current) return;
        recorder.record();
        started = true;
        if (recorder.uri) current.current = new File(recorder.uri);
      } finally {
        if (!started) await setAudioModeAsync({ allowsRecording: false });
      }
    },
  });
  const { mutate: toggleRecording, isPending: capturePending } = capture;
  const autoStopped = useRef(false);
  useEffect(() => {
    if (!state.isRecording) autoStopped.current = false;
    if (
      state.isRecording &&
      state.durationMillis >= 60000 &&
      !capturePending &&
      !autoStopped.current
    ) {
      autoStopped.current = true;
      toggleRecording();
    }
  }, [
    state.isRecording,
    state.durationMillis,
    capturePending,
    toggleRecording,
  ]);
  const send = useMutation({
    mutationFn: async () => {
      if (!clip) return;
      const result = await upload(
        clip,
        "/voice/transcribe?language=" + language,
        "audio/mp4",
        transcriptSchema,
      );
      if (live.current) {
        onTranscript(result.text);
        discard(clip);
        current.current = null;
        setClip(null);
      }
    },
  });
  if (!status.data?.transcription)
    return (
      <>
        <Body muted>
          {t(
            "Voice transcription is unavailable. Type your question below.",
            "आवाज़ से लिखने की सुविधा अनुपलब्ध है। नीचे अपना प्रश्न लिखें।",
          )}
        </Body>
        <ErrorText error={status.error} />
      </>
    );
  return (
    <Card>
      <Body>
        {t(
          "Record up to one minute, then send the clip to the speech provider for transcription. Review the text before asking.",
          "एक मिनट तक रिकॉर्ड करें, फिर उसे लिखित रूप में पाने के लिए वाक् सेवा को भेजें। भेजने से पहले पाठ जाँचें।",
        )}
      </Body>
      {!clip ? (
        <Action
          quiet
          disabled={disabled || capture.isPending}
          label={
            state.isRecording
              ? t("Stop recording", "रिकॉर्डिंग रोकें") +
                ` (${Math.floor(state.durationMillis / 1000)}s)`
              : t("Record question", "प्रश्न रिकॉर्ड करें")
          }
          onPress={() => capture.mutate()}
        />
      ) : (
        <Row>
          <Action
            label={t("Send for transcription", "लिप्यंतरण के लिए भेजें")}
            disabled={disabled || send.isPending}
            onPress={() => send.mutate()}
          />
          <Action
            quiet
            label={t("Discard recording", "रिकॉर्डिंग हटाएँ")}
            disabled={send.isPending}
            onPress={() => {
              discard(clip);
              current.current = null;
              setClip(null);
            }}
          />
        </Row>
      )}
      <ErrorText error={capture.error || send.error} />
    </Card>
  );
}
export function Speech({
  text,
  language,
}: {
  text: string;
  language: Language;
}) {
  const t = useCopy(),
    status = useMediaStatus(),
    player = useAudioPlayer(),
    playback = useAudioPlayerStatus(player),
    audio = useRef<File | null>(null),
    alive = useRef(true);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      discard(audio.current);
    };
  }, []);
  const play = useMutation({
    mutationFn: async () => {
      if (!audio.current) {
        const bytes = await mediaPost(
          "/voice/speak",
          "application/json",
          JSON.stringify({ text, language }),
        );
        if (!alive.current) return;
        if (!(bytes instanceof Uint8Array))
          throw new Error("Audio response unavailable.");
        const file = new File(
          Paths.cache,
          `atharv-speech-${Date.now()}-${Math.random().toString(36).slice(2)}.mp3`,
        );
        audio.current = file;
        file.write(bytes);
        player.replace(file.uri);
        setLoaded(true);
      }
      if (
        playback.didJustFinish ||
        (playback.currentTime >= playback.duration && playback.duration > 0)
      )
        await player.seekTo(0);
      player.play();
    },
  });
  if (!status.data?.speech || text.length > 4000) return null;
  return (
    <>
      <Row>
        <Action
          quiet
          disabled={play.isPending}
          label={
            playback.playing
              ? t("Pause audio", "ऑडियो विराम")
              : t("Read aloud", "सुनें")
          }
          onPress={() => (playback.playing ? player.pause() : play.mutate())}
        />
        {loaded && (
          <Action
            quiet
            label={t("Stop audio", "ऑडियो रोकें")}
            onPress={() => {
              player.pause();
              void player.seekTo(0);
            }}
          />
        )}
      </Row>
      <ErrorText error={play.error} />
    </>
  );
}
