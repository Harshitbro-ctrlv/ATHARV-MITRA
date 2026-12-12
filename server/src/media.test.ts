import assert from "node:assert/strict";
import { once } from "node:events";
import test, { type TestContext } from "node:test";
import express from "express";
import { mediaByteLimit } from "@atharv/contracts";
import { mediaRoutes } from "./media/routes";
import {
  configuredMediaProvider,
  formatObservation,
  type MediaProvider,
} from "./media/provider";
import { validAudio, validImage } from "./media/validation";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5+QAAAAASUVORK5CYII=",
  "base64",
);
const wav = Buffer.alloc(46);
wav.write("RIFF");
wav.writeUInt32LE(38, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24);
wav.writeUInt32LE(16000, 28);
wav.writeUInt16LE(2, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36);
wav.writeUInt32LE(2, 40);

async function serve(t: TestContext, provider?: MediaProvider) {
  const app = express();
  app.use(
    express.json({ limit: "16kb" }),
    (req, res, next) => {
      if (req.headers.authorization === "Bearer reader")
        res.locals.user = { _id: "reader" };
      next();
    },
    mediaRoutes(provider),
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return "http://127.0.0.1:" + address.port;
}
const auth = { Authorization: "Bearer reader" };
function upload(
  url: string,
  body: Buffer,
  mime: string,
  headers: Record<string, string> = {},
) {
  return fetch(url, {
    method: "POST",
    body: Uint8Array.from(body),
    headers: {
      ...auth,
      "Content-Type": mime,
      "X-Media-Consent": "true",
      ...headers,
    },
  });
}

test("media validates containers and rejects forged image dimensions and non-audio data", () => {
  assert.ok(validImage(png, "image/png"));
  const enormous = Buffer.from(png);
  enormous.writeUInt32BE(50_000_000, 16);
  assert.equal(validImage(enormous, "image/png"), false);
  assert.equal(validImage(png, "image/jpeg"), false);
  assert.equal(validAudio(png, "audio/mp4"), false);
  assert.ok(validAudio(wav, "audio/wav"));
});

test("missing credentials expose a disabled provider and no fabricated media", async (t) => {
  const oldKey = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    if (oldKey !== undefined) process.env.OPENAI_API_KEY = oldKey;
  });
  const base = await serve(t);
  assert.equal((await fetch(base + "/media/status")).status, 401);
  const status = await fetch(base + "/media/status", { headers: auth });
  assert.equal(status.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await status.json()).data, {
    vision: false,
    transcription: false,
    speech: false,
    provider: null,
  });
  assert.equal(
    (await upload(base + "/vision/analyze?language=en", png, "image/png"))
      .status,
    503,
  );
  assert.equal(
    (await upload(base + "/voice/transcribe?language=hi", wav, "audio/wav"))
      .status,
    503,
  );
  assert.equal(
    (await fetch(base + "/voice/speak", { method: "POST", headers: auth }))
      .status,
    503,
  );
});

test("authenticated media routes enforce consent, byte limits, risk handling, speech and transcription", async (t) => {
  let observations = 0;
  const audio = Buffer.from("fixture audio");
  const base = await serve(t, {
    async observe(bytes, mime, caption, language) {
      observations++;
      assert.deepEqual(bytes, png);
      assert.equal(mime, "image/png");
      assert.equal(caption, "सतह");
      return formatObservation({ features: ["outline"] }, language);
    },
    async transcribe(bytes, mime, language) {
      assert.deepEqual(bytes, wav);
      assert.equal(mime, "audio/wav");
      assert.equal(language, "hi");
      return "पृथ्वी";
    },
    async speak(text, language) {
      assert.equal(text, "पृथ्वी");
      assert.equal(language, "hi");
      return audio;
    },
  });
  const vision = base + "/vision/analyze?language=hi";
  assert.equal(
    (await upload(vision, png, "image/png", { "X-Media-Consent": "false" }))
      .status,
    400,
  );
  assert.equal((await upload(vision, png, "text/plain")).status, 415);
  assert.equal((await upload(vision, wav, "image/png")).status, 422);
  assert.equal(
    (await upload(vision, Buffer.alloc(mediaByteLimit + 1), "image/png"))
      .status,
    413,
  );
  assert.equal(observations, 0);
  const emergency = await upload(vision, png, "image/png", {
    "X-Media-Context": "chest%20pain",
  });
  assert.match((await emergency.json()).data.guidance, /आपातकालीन/);
  assert.equal(observations, 0);
  const image = await upload(vision, png, "image/png", {
    "X-Media-Context": encodeURIComponent("सतह"),
  });
  assert.match((await image.json()).data.observation, /रूपरेखा/);
  assert.equal(observations, 1);
  assert.equal(
    (await upload(base + "/voice/transcribe?language=hi", png, "audio/wav"))
      .status,
    422,
  );
  const transcript = await upload(
    base + "/voice/transcribe?language=hi",
    wav,
    "audio/wav",
  );
  assert.deepEqual((await transcript.json()).data, { text: "पृथ्वी" });
  const speech = await fetch(base + "/voice/speak", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json" },
    body: JSON.stringify({ text: "पृथ्वी", language: "hi" }),
  });
  assert.equal(speech.headers.get("Content-Type"), "audio/mpeg");
  assert.deepEqual(Buffer.from(await speech.arrayBuffer()), audio);
});

test("OpenAI adapters use constrained observations, language hints, private file names and bounded speech responses", async (t) => {
  const provider = configuredMediaProvider({ OPENAI_API_KEY: "test-token" })!;
  let step = 0;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    step++;
    assert.ok(init.signal);
    assert.equal(init.redirect, "error");
    if (step === 1 || step === 2) {
      assert.equal(url, "https://api.openai.com/v1/chat/completions");
      const body = JSON.parse(init.body as string);
      assert.equal(body.store, false);
      assert.equal(body.response_format.type, "json_schema");
      const content = JSON.stringify({
        features: step === 1 ? ["color", "color"] : ["illness"],
      });
      return Response.json({ choices: [{ message: { content } }] });
    }
    if (step === 3) {
      assert.equal(url, "https://api.openai.com/v1/audio/transcriptions");
      assert.ok(init.body instanceof FormData);
      assert.equal(init.body.get("language"), "hi");
      assert.equal((init.body.get("file") as File).name, "recording.wav");
      return Response.json({ text: "पृथ्वी" });
    }
    assert.equal(url, "https://api.openai.com/v1/audio/speech");
    return new Response(new Uint8Array(step === 4 ? 120 : mediaByteLimit + 1), {
      headers: { "Content-Type": "audio/mpeg" },
    });
  });
  assert.match(
    (await provider.observe(png, "image/png", "", "en")).observation,
    /color/,
  );
  await assert.rejects(provider.observe(png, "image/png", "", "hi"));
  assert.equal(await provider.transcribe(wav, "audio/wav", "hi"), "पृथ्वी");
  assert.equal((await provider.speak("पृथ्वी", "hi")).length, 120);
  await assert.rejects(provider.speak("पृथ्वी", "hi"), /Oversized/);
});
