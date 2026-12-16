import type { LibraryPassage } from "@atharv/contracts";
import type { Language } from "../chat/safety";

const notes = [
  {
    id: "dinacharya",
    aliases: ["dinacharya", "daily routine", "दिनचर्या"],
    en: [
      "Daily routine",
      "Dinacharya is the Ayurvedic term for a daily routine. It organizes recurring activities such as meals, movement, rest, and sleep around a daily rhythm.",
    ],
    hi: [
      "दिनचर्या",
      "आयुर्वेद में दिनचर्या का अर्थ रोज़ की नियमित दिनचर्या है। इसमें भोजन, शारीरिक गतिविधि, विश्राम और नींद जैसी गतिविधियों को दिन के क्रम में रखा जाता है।",
    ],
  },
  {
    id: "ritucharya",
    aliases: ["ritucharya", "seasonal routine", "ऋतुचर्या"],
    en: [
      "Seasonal routine",
      "Ritucharya is the Ayurvedic concept of a seasonal routine. It describes how everyday habits may change as the seasons change. Dinacharya describes the daily rhythm, while Ritucharya describes the seasonal rhythm.",
    ],
    hi: [
      "ऋतुचर्या",
      "आयुर्वेद में ऋतुचर्या का अर्थ मौसम के अनुसार दिनचर्या में बदलाव है। दिनचर्या रोज़ के क्रम को बताती है, जबकि ऋतुचर्या मौसम के साथ बदलने वाली आदतों को बताती है।",
    ],
  },
  {
    id: "yoga-terms",
    aliases: ["asana", "asanas", "pranayama", "आसन", "प्राणायाम"],
    en: [
      "Yoga terminology",
      "In yoga, asana refers to posture and pranayama refers to practices that regulate the breath. The two terms describe different aspects of yoga.",
    ],
    hi: [
      "योग की शब्दावली",
      "योग में आसन का अर्थ शारीरिक मुद्रा है। प्राणायाम श्वास को नियंत्रित करने वाले अभ्यासों को कहते हैं। ये दोनों शब्द योग के अलग-अलग पहलुओं को बताते हैं।",
    ],
  },
] as const;

export function searchStarterNotes(
  query: string,
  language: Language,
): LibraryPassage[] {
  if (process.env.STARTER_NOTES_ENABLED === "false") return [];
  const words = query.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const normalized = ` ${words.join(" ")} `;
  return notes.flatMap((note, index) => {
    if (!note.aliases.some((alias) => normalized.includes(` ${alias} `)))
      return [];
    const [section, text] = note[language];
    const editionId = `atharv-starter-notes-v1-${language}`;
    return [
      {
        id: `${editionId}-${note.id}`,
        editionId,
        title:
          language === "hi"
            ? "अथर्व मित्र के परिचयात्मक नोट्स"
            : "Atharv Mitra Starter Notes",
        language,
        section,
        page: index + 1,
        text,
      },
    ];
  });
}
