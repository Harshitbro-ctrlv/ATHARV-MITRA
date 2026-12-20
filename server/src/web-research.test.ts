import assert from "node:assert/strict";
import { test } from "node:test";
import { libraryPassageSchema } from "@atharv/contracts";
import { answerQuestion } from "./chat/answer";
import { parseMedlinePlus, searchWebEvidence } from "./chat/web-research";
import type { EvidenceSelector } from "./chat/provider";

const xml = `<nlmSearchResult><list><document url="https://medlineplus.gov/nutrition.html"><content name="title">&lt;span&gt;Nutrition&lt;/span&gt;</content><content name="FullSummary">&lt;p&gt;A balanced diet includes fruits, vegetables and whole grains.&lt;/p&gt;</content></document><document url="https://invalid.example/nutrition"><content name="title">Bad link</content><content name="FullSummary">This source must be excluded.</content></document></list></nlmSearchResult>`;
const [online] = parseMedlinePlus(xml);

test("online health evidence is plain text, restricted to official summaries and attributed", () => {
  assert.equal(online.title, "Nutrition");
  assert.equal(
    online.text,
    "A balanced diet includes fruits, vegetables and whole grains.",
  );
  assert.equal(online.webUrl, "https://medlineplus.gov/nutrition.html");
  assert.equal(online.sourceLicense, "public-domain");
  assert.equal(parseMedlinePlus(xml).length, 1);
  assert.throws(() =>
    parseMedlinePlus(
      '<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]><a>&x;</a>',
    ),
  );
  assert.equal(
    libraryPassageSchema.safeParse({ ...online, webUrl: "javascript:alert(1)" })
      .success,
    false,
  );
});

test("an insufficient library answer uses a web result with its original URL", async () => {
  const pdf = {
    ...online,
    id: "pdf",
    editionId: "book",
    title: "Book",
    section: undefined,
    webUrl: undefined,
    sourceLicense: undefined,
    page: 42,
  };
  let calls = 0;
  const selector: EvidenceSelector = {
    planRetrieval: async () => "healthy eating",
    select: async (_question, _language, passages) =>
      passages[0].id === "pdf"
        ? { kind: "insufficient" }
        : { kind: "quote", id: online.id, quote: online.text },
  };
  const answer = await answerQuestion(
    "What is healthy eating?",
    "en",
    async () => [pdf],
    selector,
    undefined,
    async (_q, phrase, topic) => {
      assert.equal(phrase, "healthy eating");
      assert.equal(topic, "nutrition");
      calls++;
      return [online];
    },
  );
  assert.equal(calls, 1);
  assert.equal(answer.kind, "assisted");
  assert.deepEqual(answer.sources, [online]);
  assert.match(answer.answer, /https:\/\/medlineplus.gov\/nutrition.html/);
  assert.doesNotMatch(answer.answer, /PDF p\./);
});

test("general healthy-adult plans require verified contemporary evidence and do not bypass safety", async () => {
  const selector: EvidenceSelector = {
    select: async (_question, _language, _passages, plan) => {
      assert.equal(plan, true);
      return {
        kind: "synthesis",
        citations: [{ id: online.id, quote: online.text }],
        explanation:
          "Breakfast: whole grains and fruit.\nLunch: vegetables and whole grains.",
      };
    },
    verifyExplanation: async (_q, _l, _quote, _plan, plan) => plan === true,
  };
  const noPdfSearch = async () => {
    throw new Error("Plan should use contemporary health sources");
  };
  let webCalls = 0;
  const research = async () => {
    webCalls++;
    return [online];
  };
  const answer = await answerQuestion(
    "Make a vegetarian meal plan for a healthy adult",
    "en",
    noPdfSearch,
    selector,
    undefined,
    research,
  );
  assert.equal(answer.kind, "assisted");
  assert.match(answer.answer, /Illustrative wellness plan/);
  assert.equal(webCalls, 1);
  const unsafe = await answerQuestion(
    "Create a diet plan for a 12 year old",
    "en",
    noPdfSearch,
    selector,
    undefined,
    research,
  );
  assert.equal(unsafe.kind, "medical");
  assert.equal(webCalls, 1);
  const rejected = await answerQuestion(
    "Create a diet plan",
    "en",
    noPdfSearch,
    { ...selector, verifyExplanation: async () => false },
    undefined,
    research,
  );
  assert.equal(rejected.kind, "extractive");
  assert.deepEqual(rejected.sources, [online]);
  assert.doesNotMatch(rejected.answer, /Illustrative wellness plan/);
});

test("external research sends only generic plan topics and rejects unsafe URL-shaped phrases", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: URL) => {
    calls.push(String(url));
    return new Response(
      xml.replace(
        "</list>",
        '<document url="https://medlineplus.gov/childnutrition.html"><content name="title">Child Nutrition</content><content name="FullSummary">Children have distinct nutrition needs.</content></document></list>',
      ),
    );
  });
  assert.deepEqual(
    await searchWebEvidence("private", "email alice@example.com", "general"),
    [],
  );
  assert.deepEqual(calls, []);
  const adultSources = await searchWebEvidence(
    "vegetarian diet plan for Alex, age 32",
    "private details",
    "nutrition",
  );
  assert.equal(calls.length, 1);
  assert.deepEqual(
    adultSources.map((source) => source.title),
    ["WHO — Healthy diet", "Nutrition"],
  );
  assert.equal(
    new URL(calls[0]).searchParams.get("term"),
    "vegetarian nutrition",
  );
});

test("general questions never use unrestricted web search", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected request");
  });
  assert.deepEqual(
    await searchWebEvidence(
      "Explain photosynthesis",
      "photosynthesis",
      "general",
    ),
    [],
  );
});

test("the screenshot questions receive direct grounded answers even without Gemini", async () => {
  const mother = {
    ...online,
    id: "earth",
    editionId: "book",
    title: "Atharva-Veda",
    webUrl: undefined,
    section: undefined,
    page: 1393,
    text: "Prthivi, Mother, sustainer of all living beings.",
  };
  const sleep = {
    ...mother,
    id: "sleep",
    page: 295,
    text: "O sleep, let the people sleep until dawn.",
  };
  const selector: EvidenceSelector = {
    select: async () => {
      throw new Error("Provider unavailable");
    },
  };
  const cases = [
    [
      "I am 20 year old give me the simple diet and exercise plan. From Ayurveda and Atharvaveda etc.",
      /Breakfast:[\s\S]*Exercise:[\s\S]*Ayurvedic routine/,
      "official-who-activity",
    ],
    ["Who is the mother earth ?", /Prithivi is Mother Earth/, "earth"],
    [
      "How to many hours of sleep is good according to Atharvaveda?",
      /7 to 9 hours/,
      "official-nlm-sleep",
    ],
    [
      "What Medicinal planets are help in sleep ?",
      /Chamomile and valerian[\s\S]*reliable benefit has not been established/,
      "official-nccih-sleep",
    ],
  ] as const;
  for (const [question, expected, sourceId] of cases) {
    const reply = await answerQuestion(
      question,
      "en",
      async () => [mother, sleep],
      selector,
      undefined,
      searchWebEvidence,
    );
    assert.match(reply.answer, expected);
    assert.ok(reply.sources.some((source) => source.id === sourceId));
    assert.ok(
      reply.sources.every(
        (source) => libraryPassageSchema.safeParse(source).success,
      ),
    );
  }
});

test("a fabricated online quote is replaced with the retrieved source excerpt", async () => {
  const response = await answerQuestion(
    "Create a meal plan",
    "en",
    async () => [],
    {
      select: async () => ({
        kind: "quote",
        id: online.id,
        quote: "This sentence was invented by the model.",
      }),
    },
    undefined,
    async () => [online],
  );
  assert.equal(response.kind, "extractive");
  assert.ok(response.answer.includes(online.text));
  assert.doesNotMatch(response.answer, /invented by the model/);
});
