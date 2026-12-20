import type { ChatTurn, LibraryPassage } from "@atharv/contracts";
import { resolveCitations } from "../rag/passages";
import type { EvidenceSelector } from "./provider";
import {
  classifyRequest,
  safeEvidence,
  safetyReply,
  type Language,
} from "./safety";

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
): Promise<Answer> {
  const followUp =
    /^(?:tell me more|what else|explain (?:it|that|this)|go on|can you elaborate|(?:what|how) about (?:it|that|this)|(?:can|should) i (?:do|try|use) (?:it|that|this)|aur batao|iska |uska |और बताइए|और बताओ|इसे समझा|इसके लिए)/iu.test(
      query,
    );
  const searchQuery =
    followUp && previousQuestion ? previousQuestion + "\n" + query : query;
  const risk = classifyRequest(searchQuery);
  if (risk !== "knowledge" && risk !== "wellness")
    return { kind: risk, answer: safetyReply(risk, language), sources: [] };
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
  const passages = (await retrieve(searchQuery, searchPhrase))
    .filter((p) => p.text.trim() && safeEvidence(p.text))
    .slice(0, 5);
  const abstention: Answer = {
    kind: "insufficient",
    answer: insufficient[language],
    sources: [],
  };
  if (!passages.length) return abstention;
  let evidence = [
    { source: passages[0], quote: passages[0].text.slice(0, 650).trimEnd() },
  ];
  let kind: Answer["kind"] = "extractive";
  let explanation: string | undefined;
  if (selector) {
    try {
      const choice = await selector.select(searchQuery, language, passages);
      if (choice.kind === "insufficient") return abstention;
      if (choice.kind !== "quote" && choice.kind !== "synthesis")
        return {
          kind: choice.kind,
          answer: safetyReply(choice.kind, language),
          sources: [],
        };
      const citations = choice.kind === "quote" ? [choice] : choice.citations;
      if (new Set(citations.map(({ id }) => id)).size !== citations.length)
        return abstention;
      resolveCitations(passages, citations);
      if (citations.some(({ quote }) => !safeEvidence(quote)))
        return abstention;
      evidence = citations.map(({ id, quote }) => ({
        source: passages.find((p) => p.id === id)!,
        quote,
      }));
      kind = "assisted";
      explanation = choice.explanation;
    } catch {
      return abstention;
    }
  }
  if (explanation) {
    try {
      if (
        !safeEvidence(explanation) ||
        /[\p{N}[\]<>#\n]|https?:|www\.|\b(?:page|verse|mantra|chapter|hymn)\s+[ivxlcdm]+\b/iu.test(
          explanation,
        ) ||
        !(await selector?.verifyExplanation?.(
          searchQuery,
          language,
          evidence.map(({ quote }) => quote).join("\n\n"),
          explanation,
        ))
      )
        explanation = undefined;
    } catch {
      explanation = undefined;
    }
  }
  const intro = language === "hi" ? "स्रोत का मूल अंश" : "From the source";
  const sources = evidence.map(({ source }) => source);
  const excerpts = evidence.map(({ source, quote }) => {
    const cite =
      source.section ??
      (language === "hi" ? `पृष्ठ ${source.page}` : `PDF p. ${source.page}`);
    return `“${quote}”\n${source.title}, ${cite}`;
  });
  let answer = `${intro}\n${excerpts.join("\n\n")}`;
  if (explanation) {
    const label = language === "hi" ? "व्याख्या" : "Explanation";
    answer = `${label}\n${explanation}\n\n${answer}`;
  }
  if (
    sources.some(
      (source) =>
        !source.section &&
        (risk === "wellness" || classifyRequest(source.text) === "wellness"),
    )
  )
    answer +=
      language === "hi"
        ? "\n\nयह ऐतिहासिक सामग्री है। स्वास्थ्य संबंधी सलाह के लिए योग्य स्वास्थ्य पेशेवर से संपर्क करें।"
        : "\n\nThis passage describes a historical view. For personal health advice, consult a qualified healthcare professional.";
  return { kind, answer, sources };
}
