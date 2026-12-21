import type { LibraryPassage } from "@atharv/contracts";
import {
  classifyRequest,
  needsIndividualPlanReview,
  safeEvidence,
  type Language,
} from "./safety";
import type { EvidenceSelector, HistoryTurn } from "./provider";
import type { WebResearch } from "./web-research";

type Entry = {
  keywords: RegExp;
  title: string;
  url: string;
  warningUrl?: string;
  en: string;
  hi: string;
  warning: { en: string; hi: string };
};

const catalog: Record<string, Entry> = {
  turmeric: {
    keywords: /\b(?:turmeric|curcumin)\b|हल्दी/iu,
    title: "NIH NCCIH — Turmeric: usefulness and safety",
    url: "https://www.nccih.nih.gov/health/turmeric",
    en: "Turmeric is a familiar culinary spice and has traditional Ayurvedic uses. Research has examined curcumin for several health conditions, but NCCIH concludes that the available evidence does not establish a definite health benefit from turmeric or curcumin supplements.",
    hi: "हल्दी खाना पकाने में इस्तेमाल होने वाला मसाला है और आयुर्वेद में इसके पारंपरिक उपयोग हैं। करक्यूमिन पर कई स्वास्थ्य स्थितियों के लिए शोध हुआ है, लेकिन NCCIH के अनुसार हल्दी या करक्यूमिन पूरक के निश्चित स्वास्थ्य लाभ अभी स्थापित नहीं हैं।",
    warning: {
      en: "Some concentrated formulations have been associated with liver injury. Supplements may interact with medicines, and use during pregnancy may be unsafe. Discuss supplements with a qualified clinician.",
      hi: "कुछ सांद्र उत्पादों से यकृत क्षति की रिपोर्ट मिली है। पूरक दवाओं के साथ परस्पर प्रभाव डाल सकते हैं और गर्भावस्था में असुरक्षित हो सकते हैं। इनके उपयोग से पहले योग्य डॉक्टर से सलाह लें।",
    },
  },
  triphala: {
    keywords: /\btriphala\b|त्रिफला/iu,
    title: "All India Institute of Ayurveda — Triphala",
    url: "https://aiia.gov.in/wp-content/uploads/2023/02/8.1.4-Details-of-Promotional-measures-undertaken-for-each-activity.pdf#page=25",
    warningUrl: "https://www.nccih.nih.gov/health/ayurvedic-medicine-in-depth",
    en: "Triphala is a traditional Ayurvedic preparation comprising amalaki, haritaki and bibhitaki. The traditional classification describes digestive uses. That classification alone cannot establish clinical effectiveness.",
    hi: "त्रिफला आमलकी, हरितकी और बिभीतकी से बना एक पारंपरिक आयुर्वेदिक मिश्रण है। पारंपरिक वर्गीकरण में पाचन संबंधी उपयोग बताए गए हैं। इससे चिकित्सीय प्रभावशीलता स्वतः सिद्ध नहीं होती।",
    warning: {
      en: "Discuss suitability and possible interactions with a qualified clinician before using a supplement.",
      hi: "किसी भी पूरक के उपयोग से पहले उसकी उपयुक्तता और दवाओं से संभावित परस्पर प्रभाव के बारे में योग्य डॉक्टर से सलाह लें।",
    },
  },
  brahmi: {
    keywords: /\bbrahmi\b|ब्राह्मी/iu,
    title: "Ministry of AYUSH — Medicinal plant list",
    url: "https://www.ngo.ayush.gov.in/Default/assets/front/documents/RevisedCentralSectorSchemeforNMPB_July2023.pdf#page=61",
    warningUrl: "https://www.nccih.nih.gov/health/safety",
    en: "Brahmi (Bacopa monnieri) is identified in the Ministry's medicinal plant list. The plant's inclusion in this list does not establish clinical benefits for memory or anxiety.",
    hi: "ब्राह्मी (Bacopa monnieri) मंत्रालय की औषधीय पौधों की सूची में है। सूची में होने से स्मृति या चिंता के लिए चिकित्सीय लाभ सिद्ध नहीं होता।",
    warning: {
      en: "Ask a qualified clinician about supplement safety and interactions.",
      hi: "पूरक की सुरक्षा और दवाओं से संभावित परस्पर प्रभाव के बारे में डॉक्टर से सलाह लें।",
    },
  },
  giloy: {
    keywords: /\b(?:giloy|guduchi|tinospora)\b|गिलोय|गुडूची/iu,
    title: "NIH LiverTox — Tinospora",
    url: "https://www.ncbi.nlm.nih.gov/books/NBK608429/",
    en: "Giloy (Tinospora cordifolia), also called Guduchi, has traditional Ayurvedic uses. Clinical reports associate it with potentially serious liver injury.",
    hi: "गिलोय (Tinospora cordifolia), जिसे गुडूची भी कहते हैं, के पारंपरिक आयुर्वेदिक उपयोग हैं। चिकित्सीय रिपोर्टों में इससे गंभीर यकृत क्षति की संभावना बताई गई है।",
    warning: {
      en: "Avoid self-treatment with giloy; discuss suitability with a clinician.",
      hi: "गिलोय से स्वयं उपचार करने से बचें और डॉक्टर से सलाह लें।",
    },
  },
  tulsi: {
    keywords: /\b(?:tulsi|holy basil)\b|तुलसी/iu,
    title: "National Medicinal Plants Board — Medicinal plant guidance",
    url: "https://www.nmpb.ayush.gov.in/pdf/whatsnew/Approved_Guideline_MPDS_of_NMPB.pdf#page=124",
    warningUrl: "https://www.nccih.nih.gov/health/safety",
    en: "Tulsi (Ocimum tenuiflorum) is listed in the National Medicinal Plants Board's guidance. These plant records establish its identity and traditional context, rather than demonstrated effectiveness for an illness.",
    hi: "तुलसी (Ocimum tenuiflorum) राष्ट्रीय औषधीय पादप बोर्ड के मार्गदर्शन में सूचीबद्ध है। यह पौधे की पहचान और पारंपरिक संदर्भ बताता है। किसी बीमारी के लिए प्रभावशीलता का प्रमाण अलग से चाहिए।",
    warning: {
      en: "Discuss concentrated extracts or supplements with a qualified healthcare professional.",
      hi: "सांद्र अर्क या पूरक के उपयोग से पहले योग्य स्वास्थ्य पेशेवर से सलाह लें।",
    },
  },
  avipattikar: {
    keywords: /\bavipatt?ikara?\b|अविपत्तिकर/iu,
    title: "Central Ayurveda Research Institute — Pharmacy",
    url: "https://cari.gov.in/hospital-pharmacy.html",
    warningUrl: "https://www.nccih.nih.gov/health/safety",
    en: "Avipattikara Churna is an Ayurvedic preparation stocked by the institute's dispensary for patients under a physician's prescription. The listing is not evidence that the preparation is suitable for your symptoms.",
    hi: "अविपत्तिकर चूर्ण संस्थान के औषधालय में चिकित्सक के निर्देश पर रोगियों को देने के लिए उपलब्ध आयुर्वेदिक तैयारी है। सूची से यह सिद्ध नहीं होता कि यह आपके लक्षणों के लिए उपयुक्त है।",
    warning: {
      en: "Consult a qualified clinician before considering this preparation, particularly if you take other medicines.",
      hi: "इस तैयारी पर विचार करने से पहले योग्य डॉक्टर से सलाह लें, विशेषकर यदि आप अन्य दवाएँ लेते हैं।",
    },
  },
  bloating: {
    keywords:
      /\b(?:bloating|intestinal gas|excess gas|gas problem|gas symptoms|flatulence|indigestion|weak digestion|digestion (?:is weak|problem))\b|पेट फूलना|गैस|अपच/iu,
    title: "NIDDK — Eating and nutrition for gas symptoms",
    url: "https://www.niddk.nih.gov/health-information/digestive-diseases/gas-digestive-tract/eating-diet-nutrition",
    warningUrl:
      "https://www.niddk.nih.gov/health-information/digestive-diseases/gas-digestive-tract/symptoms-causes",
    en: "Gas can result from swallowed air or the breakdown of food during digestion. Here are a few simple steps to try:\n\n- Eat slowly and try smaller meals.\n- Limit fizzy drinks and chewing gum.\n- Keep a food and symptom diary to identify personal triggers instead of eliminating entire food groups.",
    hi: "खाते समय निगली गई हवा या भोजन के पाचन से गैस बन सकती है। कुछ आसान उपाय आज़माएँ:\n\n- धीरे-धीरे खाएँ और कम मात्रा में भोजन करें।\n- कार्बोनेटेड पेय और च्युइंग गम सीमित करें।\n- भोजन और लक्षणों की डायरी रखें ताकि अपने व्यक्तिगत कारण पहचान सकें।",
    warning: {
      en: "Arrange a medical review if symptoms are frequent, suddenly change, or occur with abdominal pain, constipation, diarrhea or unintended weight loss.",
      hi: "बार-बार लक्षण होने, अचानक बदलाव आने या पेट दर्द, कब्ज, दस्त या अनचाहे वजन घटने के साथ गैस होने पर डॉक्टर से मिलें।",
    },
  },
  constipation: {
    keywords: /\b(?:constipation|kabz)\b|कब्ज/iu,
    title: "NIDDK — Constipation treatment",
    url: "https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/treatment",
    warningUrl:
      "https://www.niddk.nih.gov/health-information/digestive-diseases/constipation/symptoms-causes",
    en: "- Gradually add fiber-rich foods such as fruit, vegetables and whole grains.\n- Stay hydrated unless your clinician has restricted fluids.\n- Try regular gentle movement and respond to the urge to use the toilet.",
    hi: "- फल, सब्ज़ियाँ और साबुत अनाज जैसे रेशेदार खाद्य पदार्थ धीरे-धीरे बढ़ाएँ।\n- यदि डॉक्टर ने तरल पदार्थ सीमित नहीं किए हैं तो पर्याप्त पानी पिएँ।\n- नियमित हल्की गतिविधि करें और शौच की इच्छा को न टालें।",
    warning: {
      en: "Seek medical care promptly if you have ongoing abdominal pain, blood in stool, vomiting, fever, or cannot pass gas. If symptoms persist despite self-care, arrange a medical review.",
      hi: "लगातार पेट दर्द, मल में खून, उल्टी, बुखार या गैस न निकलने पर तुरंत चिकित्सा सहायता लें। कब्ज बना रहे तो डॉक्टर से मिलें।",
    },
  },
  cold: {
    keywords:
      /\b(?:common cold|mild cold|cold symptoms|have (?:a )?cold|cold and cough|cold remedies|runny nose|sore throat|cough|khansi|khaansi)\b|जुकाम|खांसी|खाँसी|गले में खराश/iu,
    title: "CDC — Manage common cold",
    url: "https://www.cdc.gov/common-cold/treatment/",
    en: "- Rest and drink enough fluids, unless you have a fluid restriction.\n- Saline nasal spray and a clean humidifier may ease congestion.\n- Take steps to avoid spreading respiratory infections to others.",
    hi: "- आराम करें और पर्याप्त तरल लें, यदि डॉक्टर ने तरल सीमित नहीं किए हैं।\n- नाक के लिए सलाइन स्प्रे और साफ ह्यूमिडिफायर से बंद नाक में आराम मिल सकता है।\n- संक्रमण दूसरों तक फैलने से रोकने के उपाय करें।",
    warning: {
      en: "Seek care for dehydration, breathing difficulty, worsening symptoms, fever lasting more than four days, or symptoms that have not improved after ten days. People at higher risk from flu or COVID-19 should seek advice early.",
      hi: "निर्जलीकरण, साँस लेने में परेशानी, बढ़ते लक्षण, चार दिन से अधिक बुखार या दस दिन में सुधार न होने पर चिकित्सा सहायता लें। फ्लू या कोविड से अधिक जोखिम वाले लोग जल्दी सलाह लें।",
    },
  },
  reflux: {
    keywords: /\b(?:acidity|heartburn|acid reflux)\b|एसिडिटी|सीने में जलन/iu,
    title: "MedlinePlus — Heartburn",
    url: "https://medlineplus.gov/ency/article/003114.htm",
    en: "- Try smaller meals and avoid foods that trigger your symptoms.\n- Avoid lying down soon after eating.\n- Avoid tobacco and alcohol.",
    hi: "- कम मात्रा में भोजन करें और लक्षण बढ़ाने वाले खाद्य पदार्थों से बचें।\n- भोजन के तुरंत बाद न लेटें।\n- तंबाकू और शराब से बचें।",
    warning: {
      en: "Chest pain, especially with breathlessness or pain in the arm or jaw, warrants emergency care. Seek medical review for frequent symptoms, difficulty swallowing or bleeding.",
      hi: "सीने में दर्द के साथ साँस की परेशानी या हाथ या जबड़े में दर्द होने पर आपातकालीन सहायता लें। बार-बार लक्षण, निगलने में कठिनाई या रक्तस्राव होने पर डॉक्टर से मिलें।",
    },
  },
  headache: {
    keywords: /\b(?:mild headache|tension headache|headache)\b|सिरदर्द/iu,
    title: "MedlinePlus — Managing tension headaches at home",
    url: "https://medlineplus.gov/ency/patientinstructions/000421.htm",
    en: "- For a mild, familiar headache, rest in a quiet room and try a cool cloth on your forehead.\n- Relax your shoulders and take a break from activities that aggravate the discomfort.",
    hi: "- हल्के, परिचित सिरदर्द में शांत कमरे में आराम करें और माथे पर ठंडा कपड़ा रखें।\n- कंधों को ढीला छोड़ें और दर्द बढ़ाने वाली गतिविधियों से विराम लें।",
    warning: {
      en: "Sudden or extremely severe headache, fever with headache, or new problems with speech, vision or movement require immediate care. Seek a medical review for changing or recurrent headaches.",
      hi: "अचानक या बहुत तेज सिरदर्द, सिरदर्द के साथ बुखार या बोलने, देखने या चलने में नई कठिनाई पर तुरंत चिकित्सा सहायता लें। बार-बार या बदलते सिरदर्द में डॉक्टर से मिलें।",
    },
  },
  stress: {
    keywords:
      /\b(?:stress(?:ed)?|overthinking|anxious|anxiety|worry|worried)\b|तनाव|चिंता/iu,
    title: "NHS — Get help with stress",
    url: "https://www.nhs.uk/mental-health/feelings-symptoms-behaviours/feelings-and-symptoms/stress/",
    en: "It sounds like you may be dealing with a lot. You can start with a small step.\n\n- Sit comfortably and breathe gently without forcing your breath.\n- Take a short walk or break if you can.\n- Talk to someone you trust and choose one manageable task.",
    hi: "लगता है आप काफी तनाव से गुजर रहे हैं। एक छोटे कदम से शुरुआत कर सकते हैं।\n\n- आराम से बैठें और बिना ज़ोर लगाए धीरे-धीरे साँस लें।\n- संभव हो तो छोटा विराम लें या टहलें।\n- किसी भरोसेमंद व्यक्ति से बात करें और एक आसान काम चुनें।",
    warning: {
      en: "If stress is interfering with daily life or self-help is not working, seek professional support. What has been worrying you most lately?",
      hi: "अगर तनाव रोज़मर्रा के जीवन को प्रभावित कर रहा है या ये उपाय मदद नहीं कर रहे हैं, तो पेशेवर सहायता लें। आजकल आपको सबसे अधिक किस बात की चिंता है?",
    },
  },
  ashwagandha: {
    keywords: /\bashwagandha\b|अश्वगंधा/iu,
    title: "NIH NCCIH — Ashwagandha: usefulness and safety",
    url: "https://www.nccih.nih.gov/health/ashwagandha",
    en: "Ashwagandha is used in traditional Ayurveda. Some small studies suggest possible benefits for stress or sleep, but effects vary by preparation and long-term safety is uncertain.",
    hi: "अश्वगंधा का प्रयोग पारंपरिक आयुर्वेद में होता है। कुछ छोटे अध्ययन तनाव या नींद में संभावित लाभ बताते हैं, लेकिन अलग-अलग उत्पादों के प्रभाव भिन्न हो सकते हैं और लंबे समय की सुरक्षा अनिश्चित है।",
    warning: {
      en: "Avoid use during pregnancy or breastfeeding. Liver injury has been reported, and interactions with medicines are possible. Discuss supplements with a qualified clinician, especially with thyroid or autoimmune conditions.",
      hi: "गर्भावस्था और स्तनपान में इसके उपयोग से बचें। यकृत को नुकसान और दवाओं से परस्पर प्रभाव की संभावना है। थायरॉइड या प्रतिरक्षा संबंधी स्थितियों में विशेष रूप से डॉक्टर से सलाह लें।",
    },
  },
};

export async function reviewedWellnessAnswer(
  query: string,
  language: Language,
  selector?: EvidenceSelector,
  history: HistoryTurn[] = [],
  research?: WebResearch,
  retrieve?: (query: string) => Promise<LibraryPassage[]>,
) {
  const risk = classifyRequest(query);
  if (
    risk === "emergency" ||
    risk === "unsupported" ||
    needsIndividualPlanReview(query)
  )
    return;
  if (
    /\b(?:severe|sudden|worst|persistent|chronic|blood|bleeding|vomit\w*|dehydrat\w*|faint\w*|fever|breathless\w*|swallow\w*|infant|baby|elderly|immunocompromised|overdose|dosage|dose|prescri\w*|medication|medicine|medicine[s]? band|diabet\w*|asthma|cancer|pregnan\w*|liver|kidney|heart disease|suicid\w*|self.harm)\b|गंभीर|तेज़|अचानक|खून|उल्टी|बुखार|खुराक|दवा|गर्भ|बच्च/u.test(
      query.toLowerCase(),
    )
  )
    return;
  const match = Object.entries(catalog).filter(([, entry]) =>
    entry.keywords.test(query),
  );
  const herbs = match.filter(([id]) =>
    [
      "ashwagandha",
      "turmeric",
      "triphala",
      "brahmi",
      "giloy",
      "tulsi",
      "avipattikar",
    ].includes(id),
  );
  const selected =
    herbs.length === 1 ? herbs[0] : match.length === 1 ? match[0] : undefined;
  if (!selected) return;
  const [id, entry] = selected;
  // The only exception to the general medical guard is a reviewed, fixed self-care
  // summary for a single recognized topic. Other medical requests still escalate.
  if (
    risk === "medical" &&
    classifyRequest(
      query
        .replace(entry.keywords, "")
        .replace(/\b(?:home|herbal) remed(?:y|ies) for\b/gi, ""),
    ) === "medical"
  )
    return;
  const source: LibraryPassage = {
    id: "reviewed-" + id,
    editionId: "online-reviewed",
    title: entry.title,
    section: "Reviewed summary",
    text: entry.warningUrl ? entry.en : entry.en + "\n\n" + entry.warning.en,
    page: 1,
    language: "en",
    webUrl: entry.url,
  };
  const sources = [source];
  if (entry.warningUrl) {
    sources.push({
      ...source,
      id: source.id + "-safety",
      title: "Safety and precautions",
      text: entry.warning.en,
      webUrl: entry.warningUrl,
    });
  }
  const documentResults = retrieve ? await retrieve(query).catch(() => []) : [];
  const onlineResults = research
    ? await research(query, undefined, "health").catch(() => [])
    : [];
  const live = onlineResults
    .filter(
      (item) =>
        (item.editionId === "online-medlineplus" ||
          item.editionId === "online-cdc" ||
          item.editionId === "online-nccih") &&
        entry.keywords.test(item.title) &&
        safeEvidence(item.text),
    )
    .slice(0, 2);
  const historical = documentResults
    .filter(
      (item) =>
        !item.webUrl &&
        entry.keywords.test(item.text) &&
        safeEvidence(item.text),
    )
    .slice(0, 2);
  const evidence = [{ ...source, text: entry.en }, ...live, ...historical];
  const extraLive = live.filter(
    (item) => !sources.some((existing) => existing.webUrl === item.webUrl),
  );
  let guidance = entry[language];
  if (id === "bloating") {
    const duration =
      /\b\d+\s*(?:days?|weeks?|months?|hours?)\b|\d+\s*(?:दिन|हफ्ते|महीने)/iu.test(
        query,
      );
    const afterMeals = /\bafter (?:meals?|eating)\b|खाने के बाद/iu.test(query);
    if (afterMeals)
      guidance +=
        language === "hi"
          ? "\n\nखाने के बाद होने वाले लक्षणों का समय और भोजन की मात्रा डायरी में लिखें।"
          : "\n\nSince you notice this after meals, record when symptoms start and what portions you ate.";
    if (!duration)
      guidance +=
        language === "hi"
          ? "\n\nयह समस्या कब से है?"
          : "\n\nHow long have you experienced this?";
    if (!afterMeals)
      guidance +=
        language === "hi"
          ? " क्या भोजन के बाद समस्या अधिक होती है?"
          : " Does it happen mainly after meals?";
  }
  let kind: "extractive" | "assisted" = "extractive";
  // The model may explain reviewed guidance in the user's context. The
  // escalation advice and links are always supplied by the reviewed catalog.
  if (
    id !== "bloating" &&
    risk !== "medical" &&
    selector &&
    safeEvidence(entry.en)
  ) {
    try {
      const choice = await selector.select(
        query,
        language,
        evidence,
        false,
        history,
      );
      if (choice.kind === "quote" || choice.kind === "synthesis") {
        const citations = choice.kind === "quote" ? [choice] : choice.citations;
        const explanation = choice.explanation;
        if (
          explanation &&
          safeEvidence(explanation) &&
          !/[[\]<>\p{N}]|https?:|www\./iu.test(explanation) &&
          citations.length > 0 &&
          new Set(citations.map((citation) => citation.id)).size ===
            citations.length &&
          citations.every(
            (citation) =>
              citation.quote.trim().length >= 12 &&
              evidence.some(
                (item) =>
                  item.id === citation.id && item.text.includes(citation.quote),
              ) &&
              safeEvidence(citation.quote),
          ) &&
          (await selector.verifyExplanation?.(
            query,
            language,
            citations.map((citation) => citation.quote).join("\n\n"),
            explanation,
            false,
          ))
        ) {
          guidance = explanation;
          kind = "assisted";
          for (const item of live) {
            const existingIndex = sources.findIndex(
              (existing) => existing.webUrl === item.webUrl,
            );
            if (
              existingIndex >= 0 &&
              citations.some((citation) => citation.id === item.id)
            ) {
              sources[existingIndex] = item;
            }
          }
          for (const item of historical) {
            if (citations.some((citation) => citation.id === item.id)) {
              sources.push(item);
              guidance += "\n\n" + item.title + ", PDF p. " + item.page;
            }
          }
        }
      }
    } catch {
      // A verified summary remains available when the provider is unavailable.
    }
  }
  return {
    kind,
    answer:
      (language === "en"
        ? "### General guidance\n\n"
        : "### सामान्य मार्गदर्शन\n\n") +
      guidance +
      "\n\n" +
      (language === "en"
        ? "### When to seek help\n\n"
        : "### सहायता कब लें\n\n") +
      entry.warning[language] +
      "\n\n[" +
      entry.title +
      "](" +
      entry.url +
      ")" +
      (entry.warningUrl
        ? "\n\n[" +
          (language === "en"
            ? "Safety and precautions"
            : "सुरक्षा और सावधानियाँ") +
          "](" +
          entry.warningUrl +
          ")"
        : "") +
      (extraLive.length
        ? (language === "hi"
            ? "\n\n### ऑनलाइन संदर्भ\n\n"
            : "\n\n### Further online references\n\n") +
          extraLive
            .map((item) => "[" + item.title + "](" + item.webUrl + ")")
            .join("\n\n")
        : "") +
      ([...sources, ...extraLive].some((item) =>
        item.webUrl?.startsWith("https://www.cdc.gov/"),
      )
        ? language === "hi"
          ? "\n\nCDC सामग्री का उपयोग या लिंक CDC या अमेरिकी सरकार के समर्थन का संकेत नहीं है।"
          : "\n\nUse of CDC material and links does not imply endorsement by CDC or the U.S. Government."
        : ""),
    sources: [
      ...new Map([...sources, ...live].map((item) => [item.id, item])).values(),
    ],
  };
}
