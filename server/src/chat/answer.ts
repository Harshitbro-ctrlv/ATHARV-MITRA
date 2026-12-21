import type { ChatTurn, LibraryPassage } from "@atharv/contracts";
import { resolveCitations } from "../rag/passages";
import { sourceScope } from "../library/governance";
import type { EvidenceSelector, HistoryTurn } from "./provider";
import { reviewedWellnessAnswer } from "./ayurveda-catalog";
import {
  classifyRequest,
  needsIndividualPlanReview,
  safeEvidence,
  safetyReply,
  type Language,
} from "./safety";
import {
  researchTopic,
  wantsWellnessPlan,
  type WebResearch,
} from "./web-research";

type Answer = Pick<ChatTurn, "kind" | "answer" | "sources">;
const insufficient = {
  en: "I couldn't find enough evidence in the approved library to answer that question. Try a specific theme or a word from the text.",
  hi: "स्वीकृत पुस्तकालय में इस प्रश्न के उत्तर के लिए पर्याप्त प्रमाण नहीं मिले। पाठ का कोई विशिष्ट विषय या शब्द पूछें।",
};

export async function answerQuestion(
  query: string,
  language: Language,
  retrieve: (query: string, searchPhrase?: string) => Promise<LibraryPassage[]>,
  selector?: EvidenceSelector,
  previousQuestion?: string,
  research?: WebResearch,
  history: HistoryTurn[] = [],
): Promise<Answer> {
  const followUp =
    /^(?:make (?:it|that|the plan) |adjust (?:it|that)|change (?:it|that)|what about |and for |tell me more|what else|explain (?:it|that|this)|go on|can you elaborate|(?:what|how) about (?:it|that|this)|(?:can|should) i (?:do|try|use) (?:it|that|this)|aur batao|iska |uska |और बताइए|और बताओ|इसे समझा|इसके लिए)/iu.test(
      query,
    );
  const earlierQuestion = history
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.content)
    .reverse()
    .find((text) => wantsWellnessPlan(text));
  const contextQuestion =
    previousQuestion && wantsWellnessPlan(previousQuestion)
      ? previousQuestion
      : (earlierQuestion ?? previousQuestion);
  const newSubject =
    /^(?:what about|how about|and for)\s+/iu.test(query) &&
    researchTopic(query) !== "general" &&
    !/\b(?:vegetarian|vegan|beginner|my age)\b/iu.test(query);
  const herbLocationFollowUp = Boolean(
    previousQuestion &&
    /\b(?:herbs?|medicinal plants?|medicinal planets?)\b|औषधि/iu.test(
      previousQuestion,
    ) &&
    /^(?:where (?:can|could|do|i can)|where (?:is|are)|कहाँ)/iu.test(query),
  );
  const symptomFollowUp = Boolean(
    previousQuestion &&
    /\b(?:gas problem|gas symptoms|indigestion|bloating|weak digestion|digestion is weak)\b|गैस|अपच/iu.test(
      previousQuestion,
    ) &&
    /\b(?:days?|weeks?|months?|hours?|after (?:meals?|eating)|before (?:meals?|eating)|since|every day)\b|दिन|हफ्ते|महीने|खाने के बाद/iu.test(
      query,
    ) &&
    query.length < 160,
  );
  const contextualQuery = herbLocationFollowUp
    ? `${query}\nContext: the medicinal plant discussed in the previous question (${previousQuestion}). Identify its botanical identity or location only if evidence supports it.`
    : symptomFollowUp
      ? `${previousQuestion}\n${query}`
      : followUp && previousQuestion && !newSubject
        ? [...new Set([contextQuestion, previousQuestion, query])]
            .filter(Boolean)
            .join("\n")
        : query;
  const agePattern =
    /\b(?:i am|i['’]m|age[d]?)\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:years? old|year[- ]old|yo)\b/iu;
  const ageMatch = [
    query,
    ...history
      .filter((turn) => turn.role === "user")
      .map((turn) => turn.content)
      .reverse(),
  ]
    .map((text) => text.match(agePattern))
    .find(Boolean);
  const age = Number(ageMatch?.[1] ?? ageMatch?.[2]);
  const searchQuery =
    Number.isInteger(age) &&
    age >= 1 &&
    age <= 120 &&
    !agePattern.test(contextualQuery) &&
    (wantsWellnessPlan(contextualQuery) ||
      researchTopic(contextualQuery) === "sleep")
      ? `${contextualQuery}\nI am ${age} years old.`
      : contextualQuery;
  const risk = classifyRequest(searchQuery);
  if (
    research &&
    process.env.WEB_RESEARCH_ENABLED !== "false" &&
    (!wantsWellnessPlan(searchQuery) || risk === "medical")
  ) {
    const reviewed = await reviewedWellnessAnswer(
      searchQuery,
      language,
      selector,
      history,
      research,
      retrieve,
    );
    if (reviewed) return reviewed;
  }
  if (risk !== "knowledge" && risk !== "wellness")
    return { kind: risk, answer: safetyReply(risk, language), sources: [] };
  const plan = wantsWellnessPlan(searchQuery);
  const topic = herbLocationFollowUp ? "health" : researchTopic(searchQuery);
  const modern =
    !herbLocationFollowUp &&
    (plan || topic === "sleep" || topic === "sleep-herbs");
  const namedSourceQuestion =
    !modern && sourceScope(searchQuery).editions.length > 0;
  const historicalQuestion =
    /atharvaved|ayurved|mother earth|prithivi|prthivi/iu.test(searchQuery);
  if (modern && needsIndividualPlanReview(searchQuery))
    return {
      kind: "medical",
      answer: safetyReply("medical", language),
      sources: [],
    };
  if (
    /^(?:hi|hello|hey|good (?:morning|afternoon|evening)|namaste|नमस्ते|नमस्कार)[\s!.।]*$/iu.test(
      query.trim(),
    )
  )
    return {
      kind: "greeting",
      answer:
        language === "hi"
          ? "नमस्ते! आयुर्वेद, रोज़मर्रा की सेहत या वैदिक स्रोतों के बारे में आप क्या जानना चाहते हैं?"
          : "Hello! What would you like to explore about Ayurveda, everyday wellbeing, or the Vedic sources?",
      sources: [],
    };
  let searchPhrase: string | undefined;
  try {
    const planned = await selector?.planRetrieval?.(searchQuery, language);
    if (
      planned &&
      /^[\p{L}\p{M}\p{N} ,’'()-]{3,200}$/u.test(planned) &&
      safeEvidence(planned)
    )
      searchPhrase = planned;
  } catch {
    // The original question can still be searched when planning is unavailable.
  }
  const abstention: Answer = {
    kind: "insufficient",
    answer: research
      ? language === "hi"
        ? "मुझे उपलब्ध स्रोतों में पर्याप्त प्रमाण नहीं मिले। कृपया अपना प्रश्न थोड़ा और स्पष्ट करें।"
        : "I couldn't find enough evidence in the available sources. Please try a more specific question."
      : insufficient[language],
    sources: [],
  };
  if (herbLocationFollowUp) {
    abstention.answer =
      language === "hi"
        ? "इस नाम से पौधे की सही वानस्पतिक पहचान या उपलब्धता की पुष्टि नहीं हो सकी। क्या आप उस वैदिक औषधि की बात कर रहे हैं जिसका पहले उल्लेख हुआ था?"
        : "I couldn't verify the plant's botanical identity or where it is available. Do you mean the medicinal plant mentioned in our previous discussion?";
  }
  let usedWeb = false;
  let attemptedWeb = false;
  const locationTerms = herbLocationFollowUp
    ? (query
        .toLowerCase()
        .match(/[a-z]{4,}/g)
        ?.filter(
          (word) =>
            ![
              "where",
              "could",
              "find",
              "from",
              "this",
              "plant",
              "herb",
              "available",
            ].includes(word),
        ) ?? [])
    : [];
  const eligible = (items: LibraryPassage[]) =>
    items
      .filter(
        (p) =>
          p.text.trim() &&
          safeEvidence(p.text) &&
          (!herbLocationFollowUp ||
            (/\b(?:herb|plant|botanical|species)\b|औषधि|पौधा/iu.test(p.text) &&
              (!locationTerms.length ||
                locationTerms.some((word) =>
                  `${p.title} ${p.text}`.toLowerCase().includes(word),
                )))),
      )
      .slice(0, 7);
  async function online() {
    attemptedWeb = true;
    if (!research) return [];
    try {
      const sources = eligible(
        await research(
          searchQuery,
          searchPhrase,
          topic === "general" && risk === "wellness" ? "health" : topic,
        ),
      );
      usedWeb = sources.length > 0;
      return sources;
    } catch {
      abstention.answer =
        language === "hi"
          ? "ऑनलाइन स्रोत अभी उपलब्ध नहीं हैं। कृपया कुछ देर बाद फिर प्रयास करें।"
          : "The online source service is temporarily unavailable. Please try again shortly.";
      return [];
    }
  }
  // Retrieve local evidence first. Modern health targets and practical routines
  // require contemporary guidance when the library lacks such coverage.
  let passages = await retrieve(searchQuery, searchPhrase)
    .then(eligible)
    .catch(() => []);
  if (herbLocationFollowUp && !passages.length && locationTerms.length) {
    const focused = `${locationTerms.join(" ")} herb medicinal plant`;
    passages = await retrieve(focused)
      .then(eligible)
      .catch(() => []);
  }
  if (herbLocationFollowUp && research) {
    const web = await online();
    passages = [...passages, ...web].slice(0, 7);
    // Historical habitat descriptions cannot establish a modern botanical identity or market source.
    if (!web.length) {
      const historical = passages.find(
        (p) =>
          !p.webUrl && /\b(?:grows?|found|mountains?|habitat)\b/iu.test(p.text),
      );
      const sentence = historical?.text
        .split(/(?<=[.!?])\s+/u)
        .find(
          (part) =>
            /\b(?:herb|plant)\b/iu.test(part) &&
            locationTerms.some((term) => part.toLowerCase().includes(term)),
        );
      const location = sentence?.match(
        /\b(?:which|that)\s+grows?\s+(?:on|in|at)\s+[^,.!?]{3,70}?(?=\s+and\s|[,.;!?])/iu,
      )?.[0];
      if (historical && location)
        return {
          kind: "extractive",
          answer:
            language === "hi"
              ? `वैदिक स्रोत में इस औषधीय पौधे का स्थान “${location}” बताया गया है। इसकी आधुनिक वानस्पतिक पहचान या खरीदने की जगह की पुष्टि नहीं हुई है। अज्ञात पौधे का स्वयं सेवन न करें।\n\n${historical.title}, PDF p. ${historical.page}`
              : `The Vedic passage describes the herb as “${location}”. I couldn't verify its modern botanical identity or a reliable place to obtain it. Avoid using an unidentified plant.\n\n${historical.title}, PDF p. ${historical.page}`,
          sources: [historical],
        };
    }
  }
  const yogaPlan = plan && /\byoga\b|योग/iu.test(searchQuery);
  const localYogaCoverage =
    yogaPlan &&
    passages.some(
      (source) =>
        source.editionId === "ncert-yoga-secondary-2015" &&
        /asana|pranayama|āsana/iu.test(source.text),
    );
  if (research && modern && !namedSourceQuestion && !localYogaCoverage) {
    const documents = passages;
    const web = await online();
    const historical = documents.filter((source) => !source.webUrl);
    const merged = [...web.slice(0, 7), ...historical.slice(0, 2)];
    passages = [
      ...new Map(merged.map((source) => [source.id, source])).values(),
    ];
    if (plan && !web.length && !passages.length) return abstention;
  }
  const earth = /\bmother earth\b/iu.test(searchQuery);
  if (earth && research) {
    const matched = (p: LibraryPassage) =>
      !p.webUrl &&
      /pr(?:i|)thivi|prithvi|prthvi/iu.test(p.text) &&
      /mother/iu.test(p.text) &&
      /sustain/iu.test(p.text);
    let direct = passages.find(matched);
    if (!direct)
      direct = eligible(
        await retrieve("Prthivi Mother sustainer").catch(() => []),
      ).find(matched);
    if (direct)
      return {
        kind: "extractive",
        answer:
          language === "hi"
            ? "\u092a\u0943\u0925\u094d\u0935\u0940 (Prithivi) \u0938\u092d\u0940 \u091c\u0940\u0935\u094b\u0902 \u0915\u0940 \u092a\u093e\u0932\u0928\u0915\u0930\u094d\u0924\u093e \u092e\u093e\u0924\u093e \u0939\u0948\u0902.\n\n" +
              direct.title +
              ", PDF p. " +
              direct.page
            : "Prithivi is Mother Earth in the Atharvaveda, the Earth personified as a mother who sustains living beings.\n\n" +
              direct.title +
              ", PDF p. " +
              direct.page,
        sources: [direct],
      };
  }
  if (!passages.length && !attemptedWeb && research) passages = await online();
  if (!passages.length) return abstention;
  const firstReference = () => [
    { source: passages[0], quote: passages[0].text.slice(0, 650).trimEnd() },
  ];
  let evidence = firstReference();
  let kind: Answer["kind"] = "extractive";
  let explanation: string | undefined;
  let selectedEvidence = false;
  if (selector) {
    for (;;) {
      try {
        const choice = await selector.select(
          searchQuery,
          language,
          passages,
          plan,
          history,
        );
        if (
          choice.kind === "medical" ||
          choice.kind === "emergency" ||
          choice.kind === "unsupported"
        )
          return {
            kind: choice.kind,
            answer: safetyReply(choice.kind, language),
            sources: [],
          };
        if (choice.kind === "quote" || choice.kind === "synthesis") {
          const citations =
            choice.kind === "quote" ? [choice] : choice.citations;
          if (new Set(citations.map(({ id }) => id)).size !== citations.length)
            throw new Error("Duplicate citation");
          resolveCitations(passages, citations);
          if (citations.some(({ quote }) => !safeEvidence(quote)))
            throw new Error("Unsafe quotation");
          evidence = citations.map(({ id, quote }) => ({
            source: passages.find((p) => p.id === id)!,
            quote,
          }));
          selectedEvidence = true;
          kind = "assisted";
          const candidate = choice.explanation;
          if (
            candidate &&
            safeEvidence(candidate) &&
            (!yogaPlan ||
              new Set(
                candidate
                  .toLowerCase()
                  .match(/\b[a-z]+asana\b|[\p{L}\p{M}]+ासन/gu) ?? [],
              ).size >= 2) &&
            !/[[\]<>]|https?:|www\.|\b(?:page|verse|mantra|chapter|hymn)\s+(?:\d+|[ivxlcdm]+)\b/iu.test(
              candidate,
            ) &&
            (candidate.match(/\p{N}+/gu) ?? []).every(
              (number) =>
                number === String(age) ||
                evidence.some(({ source }) =>
                  (source.text.match(/\p{N}+/gu) ?? []).some(
                    (value) => value === number,
                  ),
                ),
            ) &&
            (await selector.verifyExplanation?.(
              searchQuery,
              language,
              evidence.map(({ source }) => source.text).join("\n\n"),
              candidate,
              plan,
            ))
          )
            explanation = candidate;
          if (explanation || (!plan && !candidate)) break;
        }
      } catch {
        // A failed provider response cannot introduce unverified text or citations.
      }
      if (!research || attemptedWeb || namedSourceQuestion) break;
      const web = await online();
      if (!web.length) break;
      passages = [
        ...new Map([...web, ...passages].map((p) => [p.id, p])).values(),
      ].slice(0, 7);
      if (!selectedEvidence) evidence = firstReference();
    }
    if (!selectedEvidence && !usedWeb && !namedSourceQuestion)
      return abstention;
  }
  if (plan && !explanation && research && !attemptedWeb) {
    const web = await online();
    if (web.length) {
      passages = [...web, ...passages].slice(0, 7);
      evidence = firstReference();
      kind = "extractive";
    }
  }
  const reviewed = passages.filter(
    (source) => source.editionId === "online-reviewed",
  );
  function withOnlineReferences(answer: Answer): Answer {
    const candidates = passages.filter(
      (source) =>
        (source.editionId === "online-medlineplus" ||
          source.editionId === "online-cdc" ||
          source.editionId === "online-nccih") &&
        !answer.sources.some((existing) => existing.webUrl === source.webUrl),
    );
    const extra = candidates
      .filter(
        (source, index) =>
          candidates.findIndex(
            (item) => item.editionId === source.editionId,
          ) === index,
      )
      .slice(0, 2);
    const sources = [...answer.sources, ...extra];
    let content = answer.answer;
    if (extra.length) {
      content +=
        (language === "hi"
          ? "\n\n### अतिरिक्त ऑनलाइन संदर्भ\n\n"
          : "\n\n### Further online references\n\n") +
        extra
          .map((source) => "[" + source.title + "](" + source.webUrl + ")")
          .join("\n\n");
    }
    if (sources.some((source) => source.editionId === "online-cdc"))
      content +=
        language === "hi"
          ? "\n\nCDC सामग्री का उपयोग या लिंक CDC या अमेरिकी सरकार के समर्थन का संकेत नहीं है।"
          : "\n\nUse of CDC material and links does not imply endorsement by CDC or the U.S. Government.";
    return { ...answer, answer: content, sources };
  }
  if (
    modern &&
    usedWeb &&
    reviewed.length &&
    (!explanation ||
      (plan &&
        ["combined", "nutrition"].includes(topic) &&
        !/breakfast|नाश्ता/iu.test(explanation)) ||
      (plan &&
        ["combined", "nutrition"].includes(topic) &&
        !/lunch|दोपहर/iu.test(explanation)) ||
      (topic === "combined" &&
        !["official-who-diet", "official-who-activity"].every((id) =>
          evidence.some(({ source }) => source.id === id),
        )) ||
      (plan &&
        historicalQuestion &&
        reviewed.some((source) => source.id === "official-ayush-routine") &&
        !evidence.some(
          ({ source }) => source.id === "official-ayush-routine",
        )) ||
      (topic === "sleep" &&
        !evidence.some(({ source }) => source.id === "official-nlm-sleep")) ||
      (topic === "sleep-herbs" &&
        !evidence.some(({ source }) => source.id === "official-nccih-sleep")))
  ) {
    const historical = passages.filter(
      (source) =>
        !source.webUrl && /sleep|slumber|rest.*dawn/iu.test(source.text),
    );
    const references = reviewed
      .map((source) => "[" + source.title + "](" + source.webUrl + ")")
      .join("\n\n");
    let direct = reviewed.map((source) => source.text).join("\n\n");
    if (plan) {
      const lines = [];
      if (reviewed.some((source) => source.id === "official-who-diet"))
        lines.push(
          language === "hi"
            ? "नाश्ता: फल के साथ जई या बाजरा। दोपहर: दाल या चने, साबुत अनाज और सब्ज़ियाँ। नाश्ते में फल या मेवे। रात: साबुत अनाज, दाल और सब्ज़ियाँ।"
            : "Breakfast: oats or millet with fruit. Lunch: lentils or chickpeas with whole grains and vegetables. Snack: fruit or nuts. Dinner: whole grains, pulses and vegetables.",
        );
      if (reviewed.some((source) => source.id === "official-ayush-yoga"))
        lines.push(
          ...(language === "hi"
            ? [
                "वार्म-अप: कंधों और जोड़ों को धीरे हिलाएँ।",
                "ताड़ासन: आराम से सीधे खड़े होकर खिंचाव करें।",
                "त्रिकोणासन: अपनी क्षमता के अनुसार हल्का पार्श्व खिंचाव करें।",
                "भद्रासन: आराम से बैठकर घुटनों को बिना ज़ोर लगाए ढीला रखें।",
                "शवासन: लेटकर पूरे शरीर को आराम दें।",
                "श्वास और ध्यान: सहज श्वास लें और कुछ देर शांत बैठें।",
              ]
            : [
                "Warm-up: gentle shoulder and joint movements.",
                "Tadasana: stand tall and stretch comfortably.",
                "Trikonasana: gentle side stretch within your comfortable range.",
                "Bhadrasana: sit comfortably without forcing your knees.",
                "Shavasana: lie down and relax your body.",
                "Breathing and meditation: breathe comfortably and finish with quiet sitting.",
              ]),
        );
      if (
        !yogaPlan &&
        reviewed.some((source) => source.id === "official-who-activity")
      )
        lines.push(
          language === "hi"
            ? "व्यायाम: आराम से टहलना या साइकिल चलाना शुरू करें। धीरे-धीरे प्रति सप्ताह 150 मिनट की मध्यम गतिविधि का लक्ष्य रखें।"
            : "Exercise: begin with comfortable walking or cycling and work toward 150 minutes of moderate activity each week.",
        );
      if (reviewed.some((source) => source.id === "official-ayush-routine"))
        lines.push(
          language === "hi"
            ? "आयुर्वेदिक दिनचर्या: नियमित भोजन, दिनचर्या, स्वच्छता और योग पारंपरिक स्वास्थ्य पद्धतियों का हिस्सा हैं।"
            : "Ayurvedic routine: regular meals, daily routines, hygiene and yoga are traditional wellbeing practices.",
        );
      direct =
        (language === "hi"
          ? `${age >= 18 && age <= 120 ? `आपकी बताई उम्र ${age} साल है। ` : ""}${yogaPlan ? "यह एक आसान दैनिक योग क्रम है। धीरे करें, दर्द होने पर रुकें और श्वास न रोकें।" : "स्वस्थ वयस्क के लिए एक सरल शुरुआती दिनचर्या।"}\n\n`
          : `${age >= 18 && age <= 120 ? `At ${age}, here` : "Here"} is ${yogaPlan ? "a gentle daily yoga sequence. Move at your own pace, stop if a movement hurts, and avoid holding your breath." : "a simple starting routine for a healthy adult."}\n\n`) +
        (language === "hi"
          ? "| समय | दिनचर्या |\n| --- | --- |\n"
          : "| Time | Routine |\n| --- | --- |\n") +
        lines
          .flatMap((line) =>
            line.split(/(?<=\.|।) (?=[A-Z]|दोपहर:|नाश्ते|रात:)/u),
          )
          .map((line) => {
            const separator = line.indexOf(":");
            return separator > 0
              ? "| " +
                  line.slice(0, separator + 1) +
                  " | " +
                  line.slice(separator + 1).trim() +
                  " |"
              : "| | " + line + " |";
          })
          .join("\n");
    }
    if (topic === "sleep" && (historicalQuestion || language === "hi"))
      direct =
        (historicalQuestion
          ? language === "hi"
            ? "प्राप्त ऐतिहासिक अंशों में नींद के घंटों की सत्यापित अवधि नहीं मिली। "
            : "The retrieved historical material does not establish a verified hourly sleep target. "
          : "") +
        (language === "hi"
          ? "वयस्कों के लिए आधुनिक मार्गदर्शन हर रात 7 से 9 घंटे की नींद सुझाता है। सोने और जागने का समय नियमित रखें।"
          : "For adults, contemporary guidance recommends 7 to 9 hours each night. Keep regular sleep and wake times.");
    if (topic === "sleep-herbs")
      direct =
        language === "hi"
          ? "नींद के लिए कैमोमाइल और वेलेरियन पर अध्ययन हुए हैं, लेकिन विश्वसनीय लाभ स्थापित नहीं हुआ है। वेलेरियन की दीर्घकालिक सुरक्षा अनिश्चित है। नियमित सोने-जागने का समय और शांत, अंधेरा कमरा उपयोगी शुरुआती कदम हैं।"
          : "Chamomile and valerian have been studied for sleep, but reliable benefit has not been established. Valerian's long-term safety is uncertain. Historical references to herbs do not establish their modern effectiveness. Regular sleep and wake times and a quiet dark bedroom are practical starting points.";
    if (topic === "sleep" && age >= 18 && age <= 120)
      direct =
        (language === "hi"
          ? `आपकी बताई उम्र ${age} साल है। `
          : `At ${age}, the adult sleep guidance applies to you. `) + direct;
    return withOnlineReferences({
      kind: "extractive",
      answer:
        direct +
        (language === "hi" ? "\n\nस्रोत\n" : "\n\nSources\n") +
        references +
        (topic === "sleep" && historicalQuestion && historical.length
          ? "\n\nHistorical reference: " +
            historical[0].title +
            ", PDF p. " +
            historical[0].page
          : ""),
      sources: [
        ...reviewed,
        ...(topic === "sleep" && historicalQuestion
          ? historical.slice(0, 1)
          : []),
      ],
    });
  }
  if (plan && usedWeb && !explanation) kind = "extractive";
  const intro = language === "hi" ? "स्रोत का मूल अंश" : "From the source";
  const sources = evidence.map(({ source }) => source);
  const excerpts = evidence.map(({ source, quote }) => {
    const cite =
      source.section ??
      (language === "hi" ? `पृष्ठ ${source.page}` : `PDF p. ${source.page}`);
    return `${source.editionId === "online-reviewed" ? quote : `“${quote}”`}\n${source.title}, ${cite}${source.webUrl ? `\n${source.webUrl}` : ""}${source.sourceLicense === "CC BY-SA 4.0" ? "\nCC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)" : ""}`;
  });
  let answer = `${intro}\n${excerpts.join("\n\n")}`;
  if (explanation) {
    const label = plan
      ? language === "hi"
        ? "सामान्य स्वास्थ्य योजना"
        : "Illustrative wellness plan"
      : language === "hi"
        ? "व्याख्या"
        : "Explanation";
    const ageContext =
      (plan || topic === "sleep") &&
      age >= 18 &&
      age <= 120 &&
      !(explanation.match(/\p{N}+/gu) ?? []).some(
        (value) => value === String(age),
      )
        ? language === "hi"
          ? `आपकी बताई उम्र ${age} साल है।\n\n`
          : `For your stated age of ${age}, here is general adult guidance.\n\n`
        : "";
    answer = `${label}\n${ageContext}${explanation}\n\n${answer}`;
  }
  if (usedWeb && kind === "extractive")
    answer =
      (language === "hi"
        ? "मुझे ऑनलाइन स्रोत मिले हैं। सत्यापित AI व्याख्या या योजना अभी उपलब्ध नहीं है।"
        : "I found online sources. A verified AI explanation or plan is currently unavailable.") +
      "\n\n" +
      answer;
  if (sources.some((source) => source.sourceLicense === "CC BY-SA 4.0"))
    answer += "\n\nWikipedia-based content is adapted under CC BY-SA 4.0.";
  if (sources.some((source) => !source.section && risk === "wellness"))
    answer +=
      language === "hi"
        ? "\n\nयह ऐतिहासिक सामग्री है। स्वास्थ्य संबंधी सलाह के लिए योग्य स्वास्थ्य पेशेवर से संपर्क करें।"
        : "\n\nThis passage describes a historical view. For personal health advice, consult a qualified healthcare professional.";
  return withOnlineReferences({ kind, answer, sources });
}
