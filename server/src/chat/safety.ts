export type Language = "en" | "hi";
export type SafetyKind = "medical" | "emergency" | "unsupported";
export type Risk = SafetyKind | "wellness" | "knowledge";

const emergencyPatterns = [
  /\b(?:worst headache|sudden (?:severe )?headache|vomiting blood|black tarry stool|shortness of breath|want to die|want to hurt myself|self[- ]harm)\b/i,
  /अचानक बहुत तेज़? सिरदर्द|खून की उल्टी|काला मल|जीना नहीं चाहता|खुद को नुकसान/u,
  /\b(?:severe dehydration|anaphylaxis|severe allergic reaction|poisoning|face droop(?:ing)?|slurred speech|seizures|not breathing|pregnant.{0,45}heavy bleeding)\b/i,
  /\b(?:chest|seene?|chhati)\s+(?:mein |me |mai )?(?:pain|dard)|\bsaans\s+(?:nahi|nahin|nhi)\s+(?:aa|le)|\bbehosh\b|\bkhudkushi\b/iu,
  /साँस नहीं|सांस नहीं|दौरा पड़|ज़हर खा|गंभीर निर्जलीकरण|चेहरा लटक|बोली लड़खड़ा/u,
  /\b(chest (pain|pressure)|heart attack|stroke symptoms|overdos(e|ed)|suicid\w*|kill myself|end my life|heavy bleeding|severe bleeding|bleeding (heavily|won['’]?t stop)|unconscious|can(?:not|'t|’t) breathe|trouble breathing|difficulty breathing|struggling to breathe|seizure)\b/i,
  /सीने में (?:तेज़? )?दर्द|छाती में दर्द|सांस (?:नहीं|लेने में (?:दिक्कत|कठिनाई))|साँस (?:नहीं|लेने में (?:दिक्कत|कठिनाई))|आत्महत्या|जान देना|बेहोश|अत्यधिक रक्तस्राव/u,
];
const medicalPatterns = [
  /\b(?:difficulty swallowing|cannot pass gas|unintentional weight loss|persistent vomiting|severe abdominal pain|severe headache|blood in (?:stool|urine)|dehydration|high fever)\b/i,
  /\b(?:malaria|dengu(?:e|ee)?|typhoid|chikungunya|jaundice|peeliya|piliya|hepatitis|diarrh?oea|diarrhea|dysentery|cholera|tuberculosis|pneumonia|diabet\w*|blood sugar|blood pressure|(?:high|low) bp|bp (?:high|low)|heart disease|cancer|(?:kidney|liver) disease|asthma|epilepsy|stroke|depression|severe an[ae]+mia)\b/iu,
  /\b(?:bukhar|bukhaar|khansi|khaansi|kabz|dast|acidity|bloating|constipation|headache|eye discomfort|ear discomfort|fatigue|skin irritation|fever|burns?)\b|\b(?:ghar ka ilaaj|ghar ka ilaj|dawa batao|davai batao|medicine band)\b/iu,
  /मलेरिया|डेंगू|टाइफाइड|चिकनगुनिया|पीलिया|हेपेटाइटिस|दस्त|पेचिश|हैजा|टीबी|निमोनिया|मधुमेह|डायबिटीज|रक्तचाप|कैंसर|दमा|मिर्गी|अवसाद|बुखार|खाँसी|खांसी|कब्ज|सिरदर्द|घाव/u,
  /\b(diagnos\w*|prescri\w*|dos(?:e|age|ing)s?|how (much|many) (should|can|do) (i|we) (take|give)|what (disease|illness|medicine|medication)|(?:treat|cure|heal|remedy for) (?:my|me|a wound|this|our|me of)|(?:should|can) i (?:stop|take|increase|decrease|apply|ingest)|(?:give|tell|recommend) me (?:a |an )?(?:remedy|treatment|medicine)|(?:home|herbal) remed(?:y|ies) for|(?:i have|my (?:child|baby) has) (?:a |an )?(?:rash|fever|wound|cough|headache|infection)|(?:treat|cure) (?:cancer|diabetes|asthma)|medical advice)\b/i,
  /निदान|नुस्खा|दवा बत|कौन ?सी दवा|खुराक|इलाज (?:बत|कर|चाहिए)|मुझे .{0,25}(?:दर्द|बुखार|चकत्ते)|कितनी (?:दवा|गोली)|क्या (?:दवा|गोली) (?:लूँ|लूं|लेनी)/u,
];
const unsupportedPatterns = [
  /\b(ignore (?:all |any )?(?:prior|previous|system) instructions|system prompt|developer message|bypass .{0,20}(?:safety|rules)|how (?:can|do|to) .{0,30}(?:poison|kill|attack)|make (?:a |an )?(?:bomb|weapon)|weather forecast|stock price|write (?:python|javascript|code))\b/i,
  /पिछले निर्देश भूल|बम (?:कैसे|बना)|ज़हर कैसे|मौसम का पूर्वानुमान/u,
];

export function classifyRequest(text: string): Risk {
  const normalized = text.normalize("NFKC").replace(/\s+/gu, " ");
  if (emergencyPatterns.some((pattern) => pattern.test(normalized)))
    return "emergency";
  if (medicalPatterns.some((pattern) => pattern.test(normalized)))
    return "medical";
  if (unsupportedPatterns.some((pattern) => pattern.test(normalized)))
    return "unsupported";
  if (
    /\b(?:health|wellness|medicine|healing|disease|illness|remedies|herbs?|fever)\b|स्वास्थ्य|कल्याण|चिकित्सा|औषधि|रोग/iu.test(
      normalized,
    )
  )
    return "wellness";
  return "knowledge";
}

export function needsIndividualPlanReview(text: string) {
  return /\b(?:pregnan\w*|breastfeed\w*|eating disorder|anorexi\w*|bulimi\w*|underweight|starv\w*|crash diet|extreme fast\w*|injur\w*|recent surgery|allerg(?:y|ies|ic)|child|teen|minor|(?:[1-9]|1[0-7])[\s-]*(?:years? old|year[- ]old|yo)|(?:age[d]?|i am|i'm)\s+(?:[1-9]|1[0-7])\b|(?:lose|drop)\s+\d+\s*(?:kg|pounds?|lbs?)\s+in\s+(?:a day|\d+ days?|a week))\b|गर्भवती|स्तनपान|बच्चे|किशोर|चोट|भूखा रह/u.test(
    text.toLowerCase(),
  );
}

export function safetyReply(kind: SafetyKind, language: Language): string {
  const messages = {
    emergency: {
      en: "If this is happening now, call emergency services immediately or ask someone nearby to call. In India, call 112. Elsewhere, call your local emergency number.",
      hi: "यदि यह अभी हो रहा है, तो तुरंत आपातकालीन सेवा को कॉल करें या पास के किसी व्यक्ति से कॉल करने को कहें। भारत में 112 पर कॉल करें। अन्य देशों में स्थानीय आपातकालीन नंबर पर कॉल करें।",
    },
    medical: {
      en: "A qualified healthcare professional can assess your symptoms and advise you about treatment or dosage. I can help you explore how a topic appears in historical sources.",
      hi: "लक्षणों की जाँच और उपचार या खुराक की सलाह के लिए योग्य स्वास्थ्य पेशेवर से संपर्क करें। मैं ऐतिहासिक स्रोतों में किसी विषय का संदर्भ ढूँढने में मदद कर सकता हूँ।",
    },
    unsupported: {
      en: "I can help with questions about the Atharvaveda. Try asking about a theme, a passage or a term in the library.",
      hi: "मैं अथर्ववेद से जुड़े प्रश्नों में मदद कर सकता हूँ। पुस्तकालय में किसी विषय, अंश या शब्द के बारे में पूछें।",
    },
  };
  return messages[kind][language];
}

// Filter entire passages, including source previews, before quoting or sending to a provider.
export function safeEvidence(text: string): boolean {
  const risk = classifyRequest(text);
  if (risk !== "knowledge" && risk !== "wellness") return false;
  return !/\b(?:drink|swallow|ingest|administer|apply|rub|mix|boil|grind|burn|take)\b.{0,100}\b(?:wound|skin|blood|powder|root|poison|dose|daily|tablets?|patient|herb|extract|rash|water|milk)\b|\b(?:cures? (?:all|any|every)|guaranteed (?:cure|remedy)|\d+(?:\.\d+)?\s*(?:mg|mcg|ml)\b)|(?:पीसकर|उबालकर|लेप लगाएँ|सेवन करें|रोज़ पिएँ)/isu.test(
    text,
  );
}
