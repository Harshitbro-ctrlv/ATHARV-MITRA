import { useEffect, useRef, useState } from "react";
import {
  audioTypes,
  chatResultSchema,
  imageTypes,
  mediaByteLimit,
  mediaStatusSchema,
  observationSchema,
  transcriptSchema,
  type ChatResult,
  type MediaLanguage,
  type MediaStatus,
  type Observation,
} from "@atharv/contracts";
import { mediaRequest, mediaUpload } from "./mediaTransport";
import "./media.css";

function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

type Props = { token: string; language?: MediaLanguage };
export function MediaPanel({
  token,
  language: preferredLanguage = "en",
}: Props) {
  const [mode, setMode] = useState<"voice" | "image">(() =>
    window.location.hash === "#reader/image" ? "image" : "voice",
  );
  const [language, setLanguage] = useState(preferredLanguage);
  const [status, setStatus] = useState<MediaStatus | null>(null);
  const [statusError, setStatusError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => setLanguage(preferredLanguage), [preferredLanguage]);
  useEffect(() => {
    const controller = new AbortController();
    setStatusError("");
    mediaRequest("/media/status", token, controller.signal)
      .then(async (res) => {
        const value = mediaStatusSchema.parse((await res.json()).data);
        if (!controller.signal.aborted) setStatus(value);
      })
      .catch((error) => {
        if (!controller.signal.aborted)
          setStatusError(
            error instanceof Error
              ? error.message
              : "Could not check the media service.",
          );
      });
    return () => controller.abort();
  }, [token, attempt]);

  return (
    <section className="media-workspace" aria-label="Voice and image tools">
      <div className="media-toolbar">
        <div className="media-tabs" role="group" aria-label="Interaction mode">
          <button
            type="button"
            aria-pressed={mode === "voice"}
            onClick={() => setMode("voice")}
          >
            Voice
          </button>
          <button
            type="button"
            aria-pressed={mode === "image"}
            onClick={() => setMode("image")}
          >
            Image
          </button>
        </div>
        <label>
          Response language{" "}
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as MediaLanguage)}
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
          </select>
        </label>
      </div>
      {statusError && (
        <p role="alert">
          {statusError}{" "}
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            Retry connection
          </button>
        </p>
      )}
      {!status && !statusError && <p role="status">Checking media services…</p>}
      {mode === "image" ? (
        <ImageTool token={token} language={language} status={status} />
      ) : (
        <VoiceTool token={token} language={language} status={status} />
      )}
    </section>
  );
}
type ToolProps = {
  token: string;
  language: MediaLanguage;
  status: MediaStatus | null;
};

function ImageTool({ token, language, status }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [context, setContext] = useState("");
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [observation, setObservation] = useState<Observation | null>(null);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const preview = useObjectUrl(file);
  useEffect(() => () => request.current?.abort(), []);
  function choose(next: File | null) {
    setConsent(false);
    setObservation(null);
    setError("");
    setContext("");
    if (
      next &&
      (!(imageTypes as readonly string[]).includes(next.type) ||
        !next.size ||
        next.size > mediaByteLimit)
    ) {
      setError("Choose a JPEG or PNG up to 4 MiB.");
      next = null;
    }
    if (!next && input.current) input.current.value = "";
    setFile(next);
  }
  async function analyze() {
    if (!file || !consent) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress(0);
    setError("");
    setObservation(null);
    try {
      const data = await mediaUpload(
        "/vision/analyze?language=" + language,
        token,
        file,
        controller.signal,
        setProgress,
        context.trim(),
      );
      setObservation(observationSchema.parse(data));
    } catch (e) {
      if (!controller.signal.aborted)
        setError(e instanceof Error ? e.message : "Image analysis failed.");
    } finally {
      if (!controller.signal.aborted) setProgress(null);
    }
  }
  return (
    <div className="media-tool">
      <h3>Describe an image</h3>
      <p>
        Explore visible colors, outlines and textures. For a medical concern,
        seek guidance from a qualified clinician.
      </p>
      {status && !status.vision && (
        <p className="media-notice" role="status">
          Image analysis is unavailable because the vision provider has not been
          configured. You can still preview an image on this device.
        </p>
      )}
      <label>
        Choose an image{" "}
        <input
          ref={input}
          disabled={progress !== null}
          type="file"
          accept="image/png,image/jpeg"
          onChange={(e) => choose(e.target.files?.[0] ?? null)}
        />
      </label>
      <label className="media-camera">
        Take a photo
        <input
          ref={camera}
          disabled={progress !== null}
          type="file"
          accept="image/png,image/jpeg"
          capture="environment"
          onChange={(event) => choose(event.target.files?.[0] ?? null)}
        />
      </label>
      <small>JPEG or PNG · up to 4 MiB and 25 megapixels</small>
      {file && (
        <>
          {preview && (
            <img
              className="media-preview"
              src={preview}
              alt="Selected image preview"
              onError={() => {
                choose(null);
                setError("This image could not be opened.");
              }}
            />
          )}
          <button
            type="button"
            disabled={progress !== null}
            onClick={() => choose(null)}
          >
            Remove image
          </button>
          <label>
            Optional context{" "}
            <textarea
              value={context}
              disabled={progress !== null}
              maxLength={300}
              onChange={(e) => setContext(e.target.value)}
            />
          </label>
          <label className="media-consent">
            <input
              type="checkbox"
              disabled={progress !== null}
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            I agree to send this image, its metadata and my caption to OpenAI
            for visual description. Atharv Mitra keeps no copy of the upload.
          </label>
          <button
            type="button"
            className="media-primary"
            disabled={!consent || !status?.vision || progress !== null}
            onClick={analyze}
          >
            Describe image
          </button>
        </>
      )}
      {progress !== null && (
        <p role="status">
          {progress < 100
            ? "Uploading image · " + progress + "%"
            : "Preparing the visual description…"}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {observation && (
        <div className="media-result">
          <h4>Visual observations</h4>
          <p>{observation.observation}</p>
          <p>{observation.guidance}</p>
          <ImageLibraryQuestion token={token} language={language} observation={observation.observation} />
        </div>
      )}
    </div>
  );
}

function ImageLibraryQuestion({
  token,
  language,
  observation,
}: Pick<ToolProps, "token" | "language"> & { observation: string }) {
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<ChatResult>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const text = (
    language === "hi"
      ? "प्रश्न: " + question.trim() + "\nचित्र का वर्णन (संदर्भ): " + observation
      : "Question: " + question.trim() + "\nImage observation (context): " + observation
  );
  async function ask() {
    if (active.current || !question.trim() || text.length > 2000) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError("");
    setResult(undefined);
    try {
      const response = await mediaRequest("/chat", token, controller.signal, { text, language });
      const answer = chatResultSchema.parse((await response.json()).data);
      if (!controller.signal.aborted) setResult(answer);
    } catch (cause) {
      if (!controller.signal.aborted)
        setError(cause instanceof Error ? cause.message : "The library could not answer. Try again.");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setPending(false);
    }
  }
  return (
    <form onSubmit={(event) => { event.preventDefault(); void ask(); }}>
      <label>
        Question about the observation
        <textarea rows={2} value={question} disabled={pending} onChange={(event) => setQuestion(event.target.value)} />
      </label>
      <p>The question and observation text will be sent to chat. Published passages provide the citations.</p>
      {text.length > 2000 && <p role="status">Shorten the question to fit the 2,000-character limit.</p>}
      <button type="submit" disabled={pending || !question.trim() || text.length > 2000}>
        {pending ? "Searching the library…" : "Ask the library"}
      </button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="media-result">
          <h4>Library response</h4>
          <p>{result.answer}</p>
          {result.sources.map((source) => (
            <blockquote key={source.id}>
              {source.text}
              <cite>{source.title} · PDF page {source.page}</cite>
            </blockquote>
          ))}
        </div>
      )}
    </form>
  );
}

function VoiceTool({ token, language, status }: ToolProps) {
  const [consent, setConsent] = useState(false);
  const [phase, setPhase] = useState<
    "idle" | "permission" | "recording" | "transcribing" | "asking" | "speaking"
  >("idle");
  const [recording, setRecording] = useState<Blob | null>(null);
  const [text, setText] = useState("");
  const [answer, setAnswer] = useState<ReturnType<
    typeof chatResultSchema.parse
  > | null>(null);
  const [spoken, setSpoken] = useState<Blob | null>(null);
  const [error, setError] = useState("");
  const discard = useRef(false);
  const startedAt = useRef(0);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (phase !== "recording") return;
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - startedAt.current) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [phase]);
  const recorder = useRef<MediaRecorder | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const life = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement>(null);
  const speechUrl = useObjectUrl(spoken);
  const mime =
    typeof MediaRecorder === "undefined"
      ? undefined
      : audioTypes.find((type) => MediaRecorder.isTypeSupported(type));
  const supported = Boolean(mime && navigator.mediaDevices?.getUserMedia);
  useEffect(() => {
    const controller = new AbortController();
    life.current = controller;
    return () => {
      controller.abort();
      clearTimeout(deadline.current);
      if (recorder.current && recorder.current.state !== "inactive")
        recorder.current.stop();
      recorder.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);
  async function start() {
    if (!mime || !consent || !life.current) return;
    const signal = life.current.signal;
    let stream: MediaStream | undefined;
    setError("");
    setPhase("permission");
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const active = new MediaRecorder(stream, {
        mimeType: mime,
        audioBitsPerSecond: 64000,
      });
      recorder.current = active;
      let pieces: Blob[] = [];
      let size = 0;
      let failed = false;
      active.ondataavailable = (event) => {
        size += event.data.size;
        if (size > mediaByteLimit) {
          pieces = [];
          failed = true;
          if (!signal.aborted)
            setError(
              "The recording exceeded 4 MiB. Please record a shorter question.",
            );
          if (active.state !== "inactive") active.stop();
        } else if (event.data.size) pieces.push(event.data);
      };
      active.onerror = () => {
        failed = true;
        if (!signal.aborted)
          setError("The microphone stopped unexpectedly. Please try again.");
        if (active.state !== "inactive") active.stop();
      };
      active.onstop = () => {
        clearTimeout(deadline.current);
        active.stream.getTracks().forEach((track) => track.stop());
        if (signal.aborted) return;
        if (!discard.current && !failed && size > 0)
          setRecording(new Blob(pieces, { type: mime }));
        if (!discard.current && !size && !failed)
          setError("No audio was captured. Try the microphone again.");
        setPhase("idle");
      };
      discard.current = false;
      startedAt.current = Date.now();
      setSeconds(0);
      active.start(500);
      setRecording(null);
      setPhase("recording");
      deadline.current = setTimeout(() => {
        if (active.state !== "inactive") active.stop();
      }, 60000);
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      if (!signal.aborted) {
        setError(
          "Could not open the microphone. Check microphone access or type your question.",
        );
        setPhase("idle");
      }
    }
  }
  async function run(
    next: "transcribing" | "asking" | "speaking",
    task: (signal: AbortSignal) => Promise<void>,
  ) {
    if (!life.current) return;
    const signal = life.current.signal;
    setPhase(next);
    setError("");
    try {
      await task(signal);
    } catch (e) {
      if (!signal.aborted)
        setError(e instanceof Error ? e.message : "Request failed. Try again.");
    } finally {
      if (!signal.aborted) setPhase("idle");
    }
  }
  function transcribe() {
    if (!recording || !consent) return;
    void run("transcribing", async (signal) => {
      const data = await mediaUpload(
        "/voice/transcribe?language=" + language,
        token,
        recording,
        signal,
        () => {},
      );
      const transcript = transcriptSchema.parse(data).text;
      if (!signal.aborted) {
        setText(transcript);
        setRecording(null);
      }
    });
  }
  function ask() {
    void run("asking", async (signal) => {
      const response = await mediaRequest("/chat", token, signal, {
        text: text.trim(),
        language,
        ...(answer ? { conversationId: answer.conversationId } : {}),
      });
      const result = chatResultSchema.parse((await response.json()).data);
      if (!signal.aborted) {
        setAnswer(result);
        setSpoken(null);
      }
    });
  }
  function speak() {
    if (!answer) return;
    void run("speaking", async (signal) => {
      const response = await mediaRequest("/voice/speak", token, signal, {
        text: answer.answer,
        language,
      });
      const audio = await response.blob();
      if (!signal.aborted) setSpoken(audio);
    });
  }
  const busy = phase !== "idle";
  const canRecord = supported && Boolean(status?.transcription);
  return (
    <div className="media-tool">
      <h3>Ask a question</h3>
      <p>
        Record up to one minute or type below. You can edit the transcript
        before sending it to your chat history.
      </p>
      {status && !status.transcription && (
        <p className="media-notice">
          Speech transcription is unavailable because the speech provider has
          not been configured.
        </p>
      )}
      {!supported && (
        <p className="media-notice">
          This browser cannot record supported audio. Enter your question below.
        </p>
      )}
      {canRecord && (
        <label className="media-consent">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(e) => setConsent(e.target.checked)}
          />
          I agree to send my recording to OpenAI when I select Transcribe.
          Atharv Mitra keeps no copy of the audio.
        </label>
      )}
      {canRecord && (
        <div className="media-actions">
          {phase === "recording" ? (
            <>
              <button type="button" onClick={() => recorder.current?.stop()}>
                Stop recording
              </button>
              <button
                type="button"
                onClick={() => {
                  discard.current = true;
                  recorder.current?.stop();
                }}
              >
                Cancel recording
              </button>
              <span role="timer" aria-label="Recording time">
                {seconds}s
              </span>
            </>
          ) : (
            <button type="button" disabled={busy || !consent} onClick={start}>
              {recording ? "Record again" : "Start recording"}
            </button>
          )}
          {recording && (
            <>
              <button
                type="button"
                disabled={busy || !consent}
                onClick={transcribe}
              >
                Transcribe
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRecording(null)}
              >
                Discard recording
              </button>
            </>
          )}
        </div>
      )}
      <p role="status">
        {
          {
            idle: recording ? "Recording ready on this device." : "",
            permission: "Waiting for microphone permission…",
            recording: "Recording · microphone active",
            transcribing: "Transcribing recording…",
            asking: "Searching the knowledge library…",
            speaking: "Preparing spoken response…",
          }[phase]
        }
      </p>
      <label>
        Question or transcript{" "}
        <textarea
          rows={3}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {text.trim().length > 2000 && (
        <small>Shorten your question to 2,000 characters before sending.</small>
      )}
      <div className="media-actions">
        <button
          type="button"
          disabled={busy || !text.trim() || text.trim().length > 2000}
          className="media-primary"
          onClick={ask}
        >
          Ask the library
        </button>
        {answer && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setAnswer(null);
              setSpoken(null);
              setText("");
              setError("");
              setRecording(null);
            }}
          >
            New conversation
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {answer && (
        <div className="media-result">
          <h4>Library response</h4>
          <p>{answer.answer}</p>
          {answer.sources.length > 0 && (
            <details>
              <summary>Source passages ({answer.sources.length})</summary>
              {answer.sources.map((source) => (
                <blockquote key={source.id}>
                  {source.text}
                  <cite>
                    {source.title} · PDF page {source.page}
                  </cite>
                </blockquote>
              ))}
            </details>
          )}
          {status?.speech && !spoken && (
            <button type="button" disabled={busy} onClick={speak}>
              Generate AI narration with OpenAI
            </button>
          )}
          {status && !status.speech && (
            <small>Spoken playback is unavailable.</small>
          )}
          {spoken && speechUrl && (
            <div className="media-playback">
              <audio
                aria-label="AI-generated narration of the answer"
                controls
                src={speechUrl}
                ref={player}
              />
              <button
                type="button"
                onClick={() => {
                  if (player.current) {
                    player.current.pause();
                    player.current.currentTime = 0;
                  }
                }}
              >
                Stop playback
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export default MediaPanel;
