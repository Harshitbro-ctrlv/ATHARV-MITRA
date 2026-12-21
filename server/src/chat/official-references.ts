import type { LibraryPassage } from "@atharv/contracts";

function reference(
  id: string,
  title: string,
  text: string,
  webUrl: string,
): LibraryPassage {
  return {
    id,
    editionId: "online-reviewed",
    title,
    text,
    webUrl,
    page: 1,
    language: "en",
    section: "Reviewed summary",
  };
}

export const officialReferences = {
  diet: reference(
    "official-who-diet",
    "WHO — Healthy diet",
    "A varied diet emphasizes vegetables, fruit, whole grains such as oats and millet, pulses such as lentils and chickpeas, and nuts. Limit free sugars and excess salt.",
    "https://www.who.int/en/news-room/fact-sheets/detail/healthy-diet",
  ),
  exercise: reference(
    "official-who-activity",
    "WHO — Physical activity",
    "Adults should aim for at least 150 minutes of moderate-intensity physical activity each week. Walking and cycling are examples of physical activity. Some activity is better than none.",
    "https://www.who.int/news-room/fact-sheets/detail/physical-activity",
  ),
  yoga: reference(
    "official-ayush-yoga",
    "Ministry of AYUSH — Common Yoga Protocol",
    "The protocol begins with gentle joint movements, followed by standing postures such as Tadasana and Trikonasana, seated postures such as Bhadrasana, and relaxation in Shavasana. A session can finish with comfortable breathing and meditation. Move gently within your ability and avoid forcing a posture or holding the breath.",
    "https://yoga.ayush.gov.in/uploads/assets/cyp/CYP_Book_English_2026.pdf",
  ),
  ayurveda: reference(
    "official-ayush-routine",
    "Ministry of AYUSH — NEIAH Ayurveda department",
    "Swasthavritta, the Ayurvedic approach to maintaining wellbeing, includes diet, daily and seasonal routines, hygiene and yoga.",
    "https://neiah.ayush.gov.in/ayurveda-department-7.html",
  ),
  sleep: reference(
    "official-nlm-sleep",
    "MedlinePlus — Healthy sleep",
    "Adults generally need 7 to 9 hours of sleep each night. Regular sleeping and waking times, avoiding caffeine late in the day, and a quiet dark bedroom support healthy sleep.",
    "https://medlineplus.gov/healthysleep.html",
  ),
  herbs: reference(
    "official-nccih-sleep",
    "NIH NCCIH — Sleep and complementary health",
    "Research has not conclusively established chamomile as helpful for insomnia. Findings for valerian are inconsistent and its long-term safety is uncertain.",
    "https://www.nccih.nih.gov/health/sleep-disorders-and-complementary-health-approaches",
  ),
};

export function reviewedReferences(
  topic: string,
  query: string,
): LibraryPassage[] {
  const sources: LibraryPassage[] = [];
  if (topic === "nutrition" || topic === "combined")
    sources.push(officialReferences.diet);
  if (topic === "exercise" || topic === "combined")
    sources.push(officialReferences.exercise);
  if (/\byoga\b|योग/iu.test(query) && ["exercise", "combined"].includes(topic))
    sources.unshift(officialReferences.yoga);
  if (topic === "sleep" || topic === "sleep-herbs")
    sources.push(officialReferences.sleep);
  if (topic === "sleep-herbs") sources.unshift(officialReferences.herbs);
  if (
    /ayurved|atharvaved|आयुर्वेद|अथर्ववेद/iu.test(query) &&
    ["nutrition", "exercise", "combined"].includes(topic)
  )
    sources.push(officialReferences.ayurveda);
  return sources;
}
