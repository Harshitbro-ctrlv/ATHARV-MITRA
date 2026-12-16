import express, { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import {
  imageTypes,
  audioTypes,
  mediaByteLimit,
  mediaLanguageSchema,
  speechInputSchema,
  speechAnswerRefSchema,
  type MediaLanguage,
} from "@atharv/contracts";
import { fail } from "../auth/routes";
import { classifyRequest, safetyReply } from "../chat/safety";
import { configuredMediaProvider, type MediaProvider } from "./provider";
import { validAudio, validImage } from "./validation";

export function mediaRoutes(
  provider: MediaProvider | undefined = configuredMediaProvider(),
  findSpeechAnswer?: (
    userId: unknown,
    conversationId: string,
    messageId: string,
  ) => Promise<{ text: string; language: MediaLanguage } | undefined>,
) {
  const router = Router();
  type Capability = "vision" | "transcription" | "speech";
  const supports = (capability: Capability) =>
    Boolean(
      provider &&
      (provider.capabilities?.[capability] ?? true) &&
      (capability !== "speech" ||
        provider.name !== "Gemini" ||
        findSpeechAnswer),
    );
  router.use(["/media", "/vision", "/voice"], (_req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    if (!res.locals.user?._id)
      return fail(res, 401, "INVALID_SESSION", "Sign in again");
    next();
  });
  router.get("/media/status", (_req, res) => {
    res.json({
      success: true,
      data: {
        vision: supports("vision"),
        transcription: supports("transcription"),
        speech: supports("speech"),
        provider: provider ? (provider.name ?? "OpenAI") : null,
      },
    });
  });
  router.use(
    ["/vision", "/voice"],
    rateLimit({
      windowMs: 60000,
      limit: 20,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      keyGenerator: (_req, res) => String(res.locals.user._id),
      handler: (_req, res) =>
        fail(
          res,
          429,
          "THROTTLED",
          "Too many media requests. Try again in a minute.",
        ),
    }),
  );
  const available =
    (capability: Capability): RequestHandler =>
    (_req, res, next) => {
      if (!supports(capability))
        return fail(
          res,
          503,
          "MEDIA_UNAVAILABLE",
          "The media provider is not configured.",
        );
      next();
    };
  const parseUpload = express.raw({
    type: () => true,
    limit: mediaByteLimit,
    inflate: false,
  });
  function upload(
    types: readonly string[],
    capability: Capability,
  ): RequestHandler[] {
    return [
      (req, res, next) => {
        if (req.get("X-Media-Consent") !== "true")
          return fail(
            res,
            400,
            "CONSENT_REQUIRED",
            "Confirm consent to provider processing before uploading.",
          );
        if (
          !types.includes(
            req.get("Content-Type")?.split(";")[0].trim().toLowerCase() || "",
          )
        )
          return fail(
            res,
            415,
            "UNSUPPORTED_MEDIA",
            "Unsupported upload format.",
          );
        if (!mediaLanguageSchema.safeParse(req.query.language).success)
          return fail(res, 400, "INVALID_INPUT", "Choose English or Hindi.");
        next();
      },
      available(capability),
      (req, _res, next) => {
        const deadline = setTimeout(() => req.destroy(), 30000);
        req.once("close", () => clearTimeout(deadline));
        next();
      },
      (req, res, next) =>
        parseUpload(req, res, (error) => {
          if (!error) return next();
          if (error.type === "entity.too.large")
            return fail(res, 413, "TOO_LARGE", "Choose a file up to 4 MiB.");
          if (error.type === "encoding.unsupported")
            return fail(
              res,
              415,
              "UNSUPPORTED_MEDIA",
              "Compressed uploads are unsupported.",
            );
          return fail(
            res,
            400,
            "INVALID_UPLOAD",
            "The upload could not be read.",
          );
        }),
      (req, res, next) => {
        if (!Buffer.isBuffer(req.body) || !req.body.length)
          return fail(res, 400, "EMPTY_UPLOAD", "Choose a nonempty file.");
        next();
      },
    ];
  }
  router.post(
    "/vision/analyze",
    ...upload(imageTypes, "vision"),
    async (req, res) => {
      const mime = req.get("Content-Type")!.split(";")[0].trim().toLowerCase();
      const language = mediaLanguageSchema.parse(req.query.language);
      let context: string;
      try {
        context = decodeURIComponent(req.get("X-Media-Context") || "").trim();
      } catch {
        return fail(res, 400, "INVALID_INPUT", "Invalid image caption.");
      }
      if (context.length > 300)
        return fail(
          res,
          400,
          "INVALID_INPUT",
          "Limit the caption to 300 characters.",
        );
      if (!validImage(req.body, mime))
        return fail(
          res,
          422,
          "INVALID_IMAGE",
          "Choose a valid JPEG or PNG under 25 megapixels.",
        );
      const risk = classifyRequest(context);
      if (
        context &&
        (risk === "emergency" || risk === "medical" || risk === "unsupported")
      )
        return res.json({
          success: true,
          data: {
            observation:
              language === "hi"
                ? "तस्वीर का विश्लेषण नहीं किया गया।"
                : "Image analysis was skipped.",
            guidance: safetyReply(risk, language),
          },
        });
      try {
        res.json({
          success: true,
          data: await provider!.observe(req.body, mime, context, language),
        });
      } catch {
        fail(
          res,
          502,
          "VISION_FAILED",
          "The image could not be described. Try again later.",
        );
      }
    },
  );
  router.post(
    "/voice/transcribe",
    ...upload(audioTypes, "transcription"),
    async (req, res) => {
      const mime = req.get("Content-Type")!.split(";")[0].trim().toLowerCase();
      if (!validAudio(req.body, mime))
        return fail(
          res,
          422,
          "INVALID_AUDIO",
          "Choose a valid voice recording.",
        );
      try {
        const text = await provider!.transcribe(
          req.body,
          mime,
          mediaLanguageSchema.parse(req.query.language),
        );
        res.json({ success: true, data: { text } });
      } catch {
        fail(
          res,
          502,
          "TRANSCRIPTION_FAILED",
          "Transcription failed. Record again or type your question.",
        );
      }
    },
  );
  router.post("/voice/speak", available("speech"), async (req, res) => {
    let input = req.body;
    if (provider?.name === "Gemini") {
      const reference = speechAnswerRefSchema.safeParse(input);
      if (!reference.success)
        return fail(
          res,
          400,
          "INVALID_INPUT",
          "Choose a written answer to read aloud.",
        );
      input = await findSpeechAnswer?.(
        res.locals.user._id,
        reference.data.conversationId,
        reference.data.messageId,
      );
      if (!input) return fail(res, 404, "NOT_FOUND", "Answer unavailable.");
    }
    const result = speechInputSchema.safeParse(input);
    if (!result.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Enter 1–4000 characters and choose English or Hindi.",
      );
    try {
      const audio = await provider!.speak(
        result.data.text,
        result.data.language,
      );
      res.type(provider?.speechMime ?? "audio/mpeg").send(audio);
    } catch {
      fail(
        res,
        502,
        "SPEECH_FAILED",
        "Spoken playback is unavailable. The written answer is still available.",
      );
    }
  });
  return router;
}
