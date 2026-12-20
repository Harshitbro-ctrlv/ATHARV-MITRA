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

export const answerEvidenceLimit = 5;

async function searchWithPlan(
  query: string,
  language: Language,
  retrieve: (query: string) => Promise<LibraryPassage[]>,
  selector?: EvidenceSelector,
) {
  const original = retrieve(query);
  const planSearch = selector?.planSearch?.bind(selector);
  if (!planSearch) return original;
  const planned = Promise.resolve()
    .then(() => planSearch(query, language))
    .then((plan) => {
      const normalized = plan.normalize("NFC").trim();
      if (
        !normalized ||
        normalized.length > 300 ||
        normalized === query.normalize("NFC").trim()
      )
        return [];
      // A rewrite can improve recall, but it cannot replace the reader's question.
      return retrieve(normalized);
    });
  const [primary, additional] = await Promise.allSettled([original, planned]);
  if (
    primary.status === "rejected" &&
    (additional.status === "rejected" || additional.value.length === 0)
  )
    throw primary.reason;
  const first = primary.status === "fulfilled" ? primary.value : [];
  const second = additional.status === "fulfilled" ? additional.value : [];
  const candidates = new Map<string, LibraryPassage>();
  for (let rank = 0; rank < Math.max(first.length, second.length); rank++) {
    for (const passage of [first[rank], second[rank]]) {
      if (passage && !candidates.has(passage.id))
        candidates.set(passage.id, passage);
    }
  }
  return [...candidates.values()];
}

export async function answerQuestion(
  query: string,
  language: Language,
  retrieve: (query: string) => Promise<LibraryPassage[]>,
  selector?: EvidenceSelector,
  previousQuestion?: string,
  onEvidence?: (passages: LibraryPassage[]) => void,
): Promise<Answer> {
  const followUp =
    /^(?:tell me more|what else|explain (?:it|that|this)|go on|can you elaborate|और बताइए|और बताओ|इसे समझा)/iu.test(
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
  const passages = (
    await searchWithPlan(searchQuery, language, retrieve, selector)
  )
    .filter((p) => p.text.trim() && safeEvidence(p.text))
    .slice(0, answerEvidenceLimit);
  onEvidence?.(passages);
  const abstention: Answer = {
    kind: "insufficient",
    answer: insufficient[language],
    sources: [],
  };
  if (!passages.length) return abstention;
  let source = passages[0];
  let quote = source.text.slice(0, 650).trimEnd();
  let kind: Answer["kind"] = "extractive";
  let explanation: string | undefined;
  if (selector) {
    try {
      const choice = await selector.select(searchQuery, language, passages);
      if (choice.kind === "insufficient") return abstention;
      if (choice.kind !== "quote")
        return {
          kind: choice.kind,
          answer: safetyReply(choice.kind, language),
          sources: [],
        };
      // The model chooses a span. Source identity, text, and page are validated locally.
      resolveCitations(passages, [choice]);
      if (safeEvidence(choice.quote)) {
        source = passages.find((p) => p.id === choice.id)!;
        quote = choice.quote;
        kind = "assisted";
        if (
          choice.explanation &&
          safeEvidence(choice.explanation) &&
          !/[\p{N}[\]<>#\n]|https?:|www\.|\b(?:page|verse|mantra|chapter|hymn)\s+[ivxlcdm]+\b/iu.test(
            choice.explanation,
          ) &&
          (await selector.verifyExplanation?.(
            searchQuery,
            language,
            quote,
            choice.explanation,
          ))
        ) {
          explanation = choice.explanation;
        }
      }
    } catch {
      // A timeout, unavailable service or invalid quotation uses the original source extract.
    }
  }
  const intro = language === "hi" ? "स्रोत का मूल अंश" : "From the source";
  const cite =
    language === "hi" ? `पृष्ठ ${source.page}` : `PDF p. ${source.page}`;
  let answer = `${intro}\n“${quote}”\n${source.title}, ${cite}`;
  if (explanation) {
    const label = language === "hi" ? "व्याख्या" : "Explanation";
    answer = `${label}\n${explanation}\n\n${answer}`;
  }
  if (risk === "wellness" || classifyRequest(source.text) === "wellness")
    answer +=
      language === "hi"
        ? "\n\nयह ऐतिहासिक सामग्री है। स्वास्थ्य संबंधी सलाह के लिए योग्य स्वास्थ्य पेशेवर से संपर्क करें।"
        : "\n\nThis passage describes a historical view. For personal health advice, consult a qualified healthcare professional.";
  return { kind, answer, sources: [source] };
}
