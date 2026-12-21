import { createHash } from "node:crypto";
import { DOMParser } from "@xmldom/xmldom";
import { z } from "zod";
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
  refresh?: boolean,
) => Promise<LibraryPassage[]>;

export function researchTopic(query: string): ResearchTopic {
  if (
    /\b(?:hymns?|mantras?|verses?|suktas?)\b|सूक्त|मंत्र|श्लोक/iu.test(query) &&
    !/\b(?:modern|current|today|diet plan|exercise plan)\b|आधुनिक/iu.test(query)
  )
    return "general";
  if (
    /\b(?:dinacharya|ayurvedic daily routine)\b|आयुर्वेदिक दिनचर्या/iu.test(query)
  )
    return "combined";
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
    /\b(?:diet|meal|nutrition|food|eating|vegetarian|vegan|protein|fiber|vitamins?|minerals?|calcium|magnesium|zinc)\b|आहार|भोजन|खाना|पोषण|डाइट|प्रोटीन|फाइबर|विटामिन|कैल्शियम|आयरन/iu.test(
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
  if (publicSubjects.some(([pattern]) => pattern.test(query))) return "health";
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

// Map the question and retrieval phrase to public subject terms. Never transmit
// a person's raw question, name, identifiers or conversation to search services.
const publicSubjects: Array<[RegExp, string]> = [
  [/\b(?:constipation|kabz)\b|कब्ज/iu, "constipation"],
  [
    /\b(?:bloating|intestinal gas|gas problem|gas symptoms|flatulence|indigestion|weak digestion|digestion (?:is weak|problem)|acidity|heartburn|acid reflux)\b|एसिडिटी|अपच|गैस/iu,
    "indigestion",
  ],
  [
    /\b(?:cold|cough|sore throat|khansi)\b|जुकाम|खांसी|खाँसी|गले में खराश/iu,
    "common cold",
  ],
  [/\b(?:headache|migraine)\b|सिरदर्द/iu, "headache"],
  [/\bashwagandha\b|अश्वगंधा/iu, "ashwagandha"],
  [/\b(?:turmeric|curcumin)\b|हल्दी/iu, "turmeric"],
  [/\bchamomile\b/iu, "chamomile"],
  [/\bvalerian\b/iu, "valerian"],
  [/\bginger\b|अदरक/iu, "ginger"],
  [/\btriphala\b|त्रिफला/iu, "triphala"],
  [/\b(?:giloy|guduchi)\b|गिलोय/iu, "tinospora cordifolia"],
  [/\bbrahmi\b|ब्राह्मी/iu, "bacopa monnieri"],
  [
    /\b(?:stress|anxiety|anxious|overthinking|mental wellness)\b|तनाव|चिंता/iu,
    "stress management",
  ],
  [/\b(?:tulsi|avipattikar)\b|तुलसी|अविपत्तिकर/iu, "herbal supplements"],
  [/\b(?:wound|cut|scrape|first aid)\b|घाव/iu, "first aid"],
  [/\b(?:skin|rash|acne|eczema)\b|त्वचा/iu, "skin care"],
  [/\b(?:mouth|oral|teeth|tooth|gum|dental)\b|दांत|दाँत|मुंह/iu, "oral health"],
  [/\b(?:leg|knee|joint|muscle)\b/iu, "physical activity"],
  [/\b(?:fatigue|tired|energy)\b/iu, "fatigue"],
  [/\b(?:hydration|water|dehydration)\b/iu, "drinking water"],
  [/\b(?:yoga|meditation|pranayama)\b/iu, "yoga"],
  [/\b(?:vrshabha|vrishabha|rishabha|rshabha)\b/iu, "Vrshabha medicinal plant"],
  [
    /\b(?:ayurved\w*|traditional medicine|complementary health|herbs?|medicinal plants?)\b/iu,
    "complementary and integrative health",
  ],
];

function researchTerms(
  query: string,
  phrase: string | undefined,
  topic: ResearchTopic,
) {
  const combined = query + " " + (phrase ?? "");
  if (topic === "combined")
    return ["nutrition healthy eating", "exercise physical activity"];
  if (topic === "sleep") return ["healthy sleep"];
  if (topic === "sleep-herbs") return ["healthy sleep", "herbal supplements"];
  if (topic === "nutrition") {
    const nutrients: Array<[RegExp, string]> = [
      [/\bprotein\b|प्रोटीन/iu, "protein"],
      [/\b(?:dietary fiber|fibre|fiber)\b|फाइबर/iu, "dietary fiber"],
      [/\bvitamin d\b/iu, "vitamin D"],
      [/\bvitamin b12\b/iu, "vitamin B12"],
      [/\bvitamin c\b/iu, "vitamin C"],
      [/\bcalcium\b|कैल्शियम/iu, "calcium"],
      [/\biron\b|आयरन/iu, "iron"],
      [/\bmagnesium\b/iu, "magnesium"],
      [/\bzinc\b/iu, "zinc"],
    ];
    const nutrient = nutrients.find(([pattern]) => pattern.test(combined));
    if (nutrient && !wantsWellnessPlan(query)) return [nutrient[1]];
    const diet = /\b(?:vegetarian|vegan)\b/iu.test(combined)
      ? "vegetarian nutrition"
      : "nutrition healthy eating";
    if (/\b(?:protein|fiber|vitamins?|minerals?)\b/iu.test(combined))
      return [diet, "nutrition"];
    return [diet];
  }
  if (topic === "exercise")
    return /\byoga\b/iu.test(combined)
      ? ["yoga", "exercise physical activity"]
      : ["exercise physical activity"];
  const subject = publicSubjects.find(([pattern]) => pattern.test(combined));
  return subject ? [subject[1]] : [];
}

async function fetchText(url: URL, maxBytes = 512_000) {
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(6000),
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
      if (bytes > maxBytes) throw new Error("Online source response too large");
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
  provider: "medlineplus" | "cdc" | "nccih",
  reviewedDate?: string,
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
      section:
        provider === "medlineplus"
          ? "Source: MedlinePlus, National Library of Medicine"
          : provider === "nccih"
            ? "Source: NIH NCCIH; live fact sheet"
            : "Source: CDC; public health reference" +
              (reviewedDate ? " (reviewed " + reviewedDate + ")" : ""),
      webUrl: url,
      ...(provider !== "cdc" ? { sourceLicense: "public-domain" } : {}),
    });
    return parsed.success ? [parsed.data] : [];
  });
}

function plainHtml(html: string) {
  const spaced = html.replace(
    /<\/?(?:p|li|br|h[1-6]|ul|ol|div)\b[^>]*>/gi,
    " ",
  );
  const doc = new DOMParser({ onError: () => undefined }).parseFromString(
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

const cdcEntry = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  sourceUrl: z.string(),
  mediaType: z.literal("HTML"),
  status: z.literal("Published"),
  source: z.object({ acronym: z.literal("CDC") }),
  dateContentReviewed: z.string().nullable().optional(),
});

function cdcArticleUrl(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname === "www.cdc.gov" &&
      !url.username &&
      !url.password &&
      !url.port &&
      !/^\/(?:mmwr|museum|nchs|statistics|data|pcd|eid|stacks)\//i.test(
        url.pathname,
      )
    );
  } catch {
    return false;
  }
}

export function parseCdcSearch(json: unknown) {
  const root = z.object({ results: z.array(z.unknown()) }).parse(json);
  return root.results.slice(0, 10).flatMap((item) => {
    const parsed = cdcEntry.safeParse(item);
    return parsed.success && cdcArticleUrl(parsed.data.sourceUrl)
      ? [parsed.data]
      : [];
  });
}

export function parseCdcContent(
  json: unknown,
  article: z.infer<typeof cdcEntry>,
) {
  const result = z
    .object({
      results: z.object({
        mediaId: z.number(),
        sourceUrl: z.string(),
        content: z.string(),
      }),
    })
    .parse(json).results;
  if (
    result.mediaId !== article.id ||
    result.sourceUrl !== article.sourceUrl ||
    !cdcArticleUrl(result.sourceUrl)
  )
    return [];
  if (
    /copyright\s*(?:\u00a9|\(c\)|protected)|all rights reserved/i.test(
      result.content,
    )
  )
    return [];
  const doc = new DOMParser({ onError: () => undefined }).parseFromString(
    "<html><body>" + result.content + "</body></html>",
    "text/html",
  );
  for (const tag of [
    "script",
    "style",
    "nav",
    "table",
    "figure",
    "footer",
    "aside",
  ]) {
    for (const node of Array.from(doc.getElementsByTagName(tag)))
      node.parentNode?.removeChild(node);
  }
  const text = Array.from(doc.getElementsByTagName("p"))
    .map((node) => node.textContent ?? "")
    .filter(
      (paragraph) =>
        !/suggested citation|age group age sleep|all rights reserved/i.test(
          paragraph.replace(/\s+/g, " "),
        ),
    )
    .join(" ");
  const date = article.dateContentReviewed?.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  return evidence(
    "CDC — " + plainHtml(article.name),
    article.sourceUrl,
    text,
    "cdc",
    date,
  );
}

const nccihPages: Record<string, [string, string]> = {
  ashwagandha: ["Ashwagandha", "ashwagandha"],
  turmeric: ["Turmeric", "turmeric"],
  ginger: ["Ginger", "ginger"],
  chamomile: ["Chamomile", "chamomile"],
  valerian: ["Valerian", "valerian"],
  "herbal supplements": ["Safe use of complementary health products", "safety"],
  "complementary and integrative health": [
    "Ayurvedic medicine",
    "ayurvedic-medicine-in-depth",
  ],
  "sleep-herbs": [
    "Sleep disorders and complementary health",
    "sleep-disorders-and-complementary-health-approaches",
  ],
};

export function parseNccihHtml(html: string, title: string, url: string) {
  const doc = new DOMParser({ onError: () => undefined }).parseFromString(
    html,
    "text/html",
  );
  for (const tag of ["script", "style", "nav", "footer", "aside", "figure"]) {
    for (const node of Array.from(doc.getElementsByTagName(tag)))
      node.parentNode?.removeChild(node);
  }
  const sections: Record<string, string[]> = {
    knowledge: [],
    safety: [],
    research: [],
  };
  let section: keyof typeof sections | undefined;
  let sectionLevel = 7;
  for (const element of Array.from(doc.getElementsByTagName("*"))) {
    const tag = element.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) {
      const text = element.textContent?.trim() ?? "";
      const level = Number(tag.slice(1));
      const next = /how much do we know/i.test(text)
        ? "knowledge"
        : /what do we know about (?:the )?safety|what about safety/i.test(text)
          ? "safety"
          : /what have we learned|what do we know about the usefulness/i.test(
                text,
              )
            ? "research"
            : undefined;
      if (next || level <= sectionLevel) {
        section = next;
        sectionLevel = level;
      }
    }
    if (section && (tag === "p" || tag === "li")) {
      const text = element.textContent?.trim();
      if (text) sections[section].push(text);
    }
  }
  return evidence(
    "NIH NCCIH — " + title,
    url,
    [...sections.knowledge, ...sections.safety, ...sections.research].join(" "),
    "nccih",
  );
}

async function nccih(term: string) {
  const page = nccihPages[term];
  if (!page || !permitRequest()) return [];
  const [title, slug] = page;
  const url = new URL("https://www.nccih.nih.gov/health/" + slug);
  return parseNccihHtml(await fetchText(url, 1_000_000), title, url.href);
}

function permitRequest() {
  if (Date.now() - windowStart >= 60000) {
    windowStart = Date.now();
    requests = 0;
  }
  if (requests >= 40) return false;
  requests++;
  return true;
}

async function medline(term: string, plan: boolean) {
  if (!permitRequest()) return [];
  const url = new URL("https://wsearch.nlm.nih.gov/ws/query");
  url.search = new URLSearchParams({
    db: "healthTopics",
    term,
    retmax: "5",
    rettype: "brief",
    tool: "AtharvMitra",
  }).toString();
  const sources = parseMedlinePlus(await fetchText(url)).filter((source) =>
    relevantTitle(source.title, term),
  );
  return plan
    ? sources.filter(
        (source) =>
          !/\b(?:child\w*|teen\w*|infant\w*|toddler\w*|bab(?:y|ies)|adolescen\w*|older adults?|senior\w*|pregnan\w*|breastfeed\w*)\b/i.test(
            source.title,
          ) && safeEvidence(source.title),
      )
    : sources;
}

function relevantTitle(title: string, term: string) {
  if (/^vitamin (?:d|c|b12)$/i.test(term))
    return title.toLowerCase().includes(term.toLowerCase());
  const words = term
    .toLowerCase()
    .split(" ")
    .filter(
      (word) => !["a", "and", "healthy", "health", "general"].includes(word),
    );
  if (term === "nutrition healthy eating" || term === "vegetarian nutrition")
    words.push("diet", "food", "vegetarian");
  if (term.includes("physical activity")) words.push("exercise", "fitness");
  if (term === "oral health") words.push("dental", "teeth", "gum", "tooth");
  if (term === "herbal supplements") words.push("herbs", "botanical");
  return words.some((word) => title.toLowerCase().includes(word));
}

async function cdc(term: string, plan: boolean) {
  if (!permitRequest()) return [];
  const url = new URL("https://tools.cdc.gov/api/v2/resources/media");
  url.search = new URLSearchParams({
    q: term,
    mediatypes: "HTML",
    languageisocode: "eng",
    sourceacronym: "CDC",
    max: "10",
  }).toString();
  const article = parseCdcSearch(JSON.parse(await fetchText(url))).find(
    (item) =>
      relevantTitle(item.name, term) &&
      safeEvidence(item.name) &&
      (!plan ||
        !/\b(?:children|childhood|teen\w*|infant\w*|older adults?|pregnan\w*)\b/i.test(
          item.name,
        )),
  );
  if (!article || !permitRequest()) return [];
  const contentUrl = new URL(
    "https://tools.cdc.gov/api/v2/resources/media/" +
      article.id +
      "/syndicate.json",
  );
  return parseCdcContent(JSON.parse(await fetchText(contentUrl)), article);
}

const pending = new Map<string, Promise<LibraryPassage[]>>();

export const searchWebEvidence: WebResearch = async (
  query,
  phrase,
  topic,
  refresh = false,
) => {
  if (process.env.WEB_RESEARCH_ENABLED === "false" || topic === "general")
    return [];
  const reviewed = reviewedReferences(topic, query).filter((source) =>
    safeEvidence(source.text),
  );
  const plan = wantsWellnessPlan(query);
  const terms = researchTerms(query, phrase, topic);
  if (!terms.length) return reviewed;
  const key = JSON.stringify([topic, plan, terms]);
  const cached = cache.get(key);
  if (!refresh && cached && cached.expires > Date.now())
    return [...reviewed, ...cached.sources].slice(0, 7);
  let running = pending.get(key);
  if (!running) {
    running = (async () => {
      const results = await Promise.allSettled([
        ...terms.map((term) => medline(term, plan)),
        cdc(
          topic === "combined" || topic === "exercise"
            ? "physical activity"
            : topic.startsWith("sleep")
              ? "sleep"
              : terms[0],
          plan,
        ),
        nccih(topic === "sleep-herbs" ? "sleep-herbs" : terms[0]),
      ]);
      // Interleave results so a single search cannot consume all available slots.
      const groups = results.map((result) =>
        result.status === "fulfilled" ? result.value : [],
      );
      const unique = new Map<string, LibraryPassage>();
      for (let index = 0; index < 3; index++) {
        for (const group of groups) {
          const source = group[index];
          if (source && !unique.has(source.webUrl ?? source.id))
            unique.set(source.webUrl ?? source.id, source);
        }
      }
      const sources = [...unique.values()].slice(0, 5);
      if (sources.length) {
        if (cache.size >= 100) cache.delete(cache.keys().next().value!);
        cache.set(key, { expires: Date.now() + 60 * 60 * 1000, sources });
      }
      return sources;
    })().finally(() => pending.delete(key));
    pending.set(key, running);
  }
  const live = await running;
  return [...reviewed, ...live].slice(0, 7);
};
