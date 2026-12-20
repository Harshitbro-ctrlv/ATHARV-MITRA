import { createHash } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { reviewedReferences } from "./official-references";
import { libraryPassageSchema, type LibraryPassage } from "@atharv/contracts";
import { safeEvidence } from "./safety";

export type ResearchTopic =
  | "general"
  | "health"
  | "nutrition"
  | "exercise"
  | "combined"
  | "sleep"
  | "sleep-herbs";
export type WebResearch = (
  query: string,
  phrase: string | undefined,
  topic: ResearchTopic,
) => Promise<LibraryPassage[]>;

export function researchTopic(query: string): ResearchTopic {
  if (/sleep|insomnia|\u0928\u0940\u0902\u0926/iu.test(query)) {
    if (
      /herbs?|medicinal (?:plants?|planets?)|\u0914\u0937\u0927\u093f|\u091c\u0921\u093c\u0940/iu.test(
        query,
      )
    )
      return "sleep-herbs";
    return "sleep";
  }
  if (
    /diet|meal|nutrition|food|\u0906\u0939\u093e\u0930|\u092d\u094b\u091c\u0928/iu.test(
      query,
    ) &&
    /exercise|workout|fitness|walking|yoga|\u0935\u094d\u092f\u093e\u092f\u093e\u092e|\u092f\u094b\u0917/iu.test(
      query,
    )
  )
    return "combined";
  if (
    /\b(?:diet|meal|nutrition|food|eating|vegetarian|vegan)\b|आहार|भोजन|खाना|पोषण|डाइट/iu.test(
      query,
    )
  )
    return "nutrition";
  if (
    /\b(?:workout|exercise|fitness|physical activity|gym|yoga|walking|training)\b|व्यायाम|कसरत|योग|वर्कआउट/iu.test(
      query,
    )
  )
    return "exercise";
  if (
    /\b(?:wellness|health|sleep|herbs?|ayurved\w*|medical|symptoms?|common cold|cough|sore throat|stomach|indigestion|wounds?|rash|skin care|pain|nausea|infection|illness)\b|स्वास्थ्य|आयुर्वेद|नींद|औषधि|जुकाम|गला|पेट/iu.test(
      query,
    )
  )
    return "health";
  return "general";
}

export function wantsWellnessPlan(query: string) {
  return (
    ["nutrition", "exercise", "combined"].includes(researchTopic(query)) &&
    /\b(?:plan|schedule|routine|menu|what should i eat|what to eat|what exercises|create|make|build|design|give me|suggest|recommend)\b|योजना|दिनचर्या|चार्ट|बनाओ|बनाइए|क्या खा|प्लान/iu.test(
      query,
    )
  );
}

const cache = new Map<string, { expires: number; sources: LibraryPassage[] }>();
const agent =
  "ATHARV-MITRA/0.1 (https://github.com/Harshitbro-ctrlv/ATHARV-MITRA)";
let windowStart = 0,
  requests = 0;

function publicTopic(phrase?: string) {
  if (
    !phrase ||
    !safeEvidence(phrase) ||
    /[\d@/\\+:]|\b(?:my|me|mine|i am|i have|my name|address|email|phone|password|patient)\b|मेरा|मेरी|मुझे|पता|फ़ोन/iu.test(
      phrase,
    )
  )
    return "";
  return (phrase.normalize("NFC").match(/[\p{L}\p{M}][\p{L}\p{M}'’-]*/gu) ?? [])
    .slice(0, 12)
    .join(" ")
    .slice(0, 160);
}

function publicQuestionTopic(query: string) {
  const match = query.match(
    /^(?:what (?:is|are)|who (?:is|was)|explain|define|tell me about|how does|what does)\s+(.+?)\s*[?.!]?$/iu,
  );
  return publicTopic(
    match?.[1]?.replace(
      /\b(?:in simple words|in detail|in plain language|briefly|please)\b/gi,
      " ",
    ),
  );
}

async function fetchText(url: URL) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(9000),
    headers: { "User-Agent": agent },
  });
  if (!response.ok || !response.body)
    throw new Error("Online source unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "",
    bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 512_000) throw new Error("Online source response too large");
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

function evidence(
  title: string,
  url: string,
  text: string,
  provider: "medlineplus",
): LibraryPassage[] {
  const normalized = text.normalize("NFC").replace(/\s+/gu, " ").trim();
  // Keep only complete, safe sentences from the public source summary.
  const sentences = [
    ...new Intl.Segmenter("en", { granularity: "sentence" }).segment(
      normalized,
    ),
  ]
    .map(({ segment }) => segment.trim())
    .filter(
      (sentence) =>
        sentence.length >= 12 &&
        sentence.length <= 1200 &&
        safeEvidence(sentence),
    );
  const excerpts: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (current.length + sentence.length + 1 > 1200) {
      excerpts.push(current);
      current = "";
    }
    current = current ? current + " " + sentence : sentence;
  }
  if (current) excerpts.push(current);
  return excerpts.slice(0, 2).flatMap((excerpt) => {
    const parsed = libraryPassageSchema.safeParse({
      id: createHash("sha256")
        .update(url + "\n" + excerpt)
        .digest("hex"),
      editionId: "online-" + provider,
      title,
      language: "en",
      text: excerpt,
      page: 1,
      section: "Source: MedlinePlus, National Library of Medicine",
      webUrl: url,
      sourceLicense: "public-domain",
    });
    return parsed.success ? [parsed.data] : [];
  });
}

function plainHtml(html: string) {
  const spaced = html.replace(
    /<\/?(?:p|li|br|h[1-6]|ul|ol|div)\b[^>]*>/gi,
    " ",
  );
  const doc = new DOMParser().parseFromString(
    `<html><body>${spaced}</body></html>`,
    "text/html",
  );
  for (const tag of ["script", "style"])
    for (const node of Array.from(doc.getElementsByTagName(tag)))
      node.parentNode?.removeChild(node);
  return doc.documentElement?.textContent?.replace(/\s+/gu, " ").trim() ?? "";
}

export function parseMedlinePlus(xml: string) {
  if (/<!ENTITY/i.test(xml)) throw new Error("Unexpected XML entities");
  const doc = new DOMParser({
    onError: (level) => {
      if (level !== "warning") throw new Error("Invalid source XML");
    },
  }).parseFromString(xml, "text/xml");
  const output: LibraryPassage[] = [];
  for (const item of Array.from(doc.getElementsByTagName("document")).slice(
    0,
    5,
  )) {
    const nodes = Array.from(item.getElementsByTagName("content"));
    const title = plainHtml(
      nodes.find((node) => node.getAttribute("name") === "title")
        ?.textContent ?? "",
    );
    const summary = nodes.find(
      (node) => node.getAttribute("name")?.toLowerCase() === "fullsummary",
    );
    const url = item.getAttribute("url");
    if (
      !title ||
      !summary ||
      !url ||
      !url.startsWith("https://medlineplus.gov/")
    )
      continue;
    const blocks = [
      ...Array.from(summary.getElementsByTagName("p")),
      ...Array.from(summary.getElementsByTagName("li")),
    ];
    // Only the NLM-produced health topic summary is reusable public-domain content.
    const text = plainHtml(
      blocks.length
        ? blocks.map((block) => block.textContent).join(" ")
        : (summary.textContent ?? ""),
    );
    output.push(...evidence(title, url, text, "medlineplus"));
  }
  return output;
}

export const searchWebEvidence: WebResearch = async (query, phrase, topic) => {
  if (process.env.WEB_RESEARCH_ENABLED === "false" || topic === "general")
    return [];
  const reviewed = reviewedReferences(topic, query).filter((source) =>
    safeEvidence(source.text),
  );
  if (["combined", "sleep", "sleep-herbs"].includes(topic)) return reviewed;
  const plan = wantsWellnessPlan(query);
  const term =
    topic === "nutrition" && plan
      ? /\b(?:vegetarian|vegan)\b|शाकाहारी/iu.test(query)
        ? "vegetarian nutrition"
        : "nutrition healthy eating"
      : topic === "exercise" && plan
        ? "exercise physical activity"
        : publicTopic(phrase) ||
          publicQuestionTopic(query) ||
          (topic === "nutrition"
            ? "nutrition healthy eating"
            : topic === "exercise"
              ? "exercise physical activity"
              : "");
  if (!term) return reviewed;
  const key = `${topic}:${plan}:${term.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now())
    return [...reviewed, ...cached.sources].slice(0, 5);
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now();
    requests = 0;
  }
  if (requests >= 40) return reviewed;
  requests++;
  let sources: LibraryPassage[];
  try {
    const url = new URL("https://wsearch.nlm.nih.gov/ws/query");
    url.search = new URLSearchParams({
      db: "healthTopics",
      term,
      retmax: "5",
      rettype: "brief",
      tool: "AtharvMitra",
    }).toString();
    sources = parseMedlinePlus(await fetchText(url));
    if (plan) {
      sources = sources.filter(
        (source) =>
          !/\b(?:child\w*|teen\w*|infant\w*|toddler\w*|bab(?:y|ies)|adolescen\w*|older adults?|senior\w*|pregnan\w*|breastfeed\w*)\b/i.test(
            source.title,
          ) && safeEvidence(source.title),
      );
    }
    sources = sources.slice(0, 5);
  } catch {
    return reviewed;
  }
  if (cache.size >= 100) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: Date.now() + 12 * 60 * 60 * 1000, sources });
  return [...reviewed, ...sources].slice(0, 5);
};
