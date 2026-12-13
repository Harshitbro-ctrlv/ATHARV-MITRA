import { ImagePlus, MessageCircle, Mic } from "lucide-react";

const modes = [
  {
    id: "chat",
    title: "Ask a question",
    description: "Study a topic with passages and page references.",
    icon: MessageCircle,
  },
  {
    id: "voice",
    title: "Speak your question",
    description: "Check the transcript before asking the library.",
    icon: Mic,
  },
  {
    id: "image",
    title: "Explore an image",
    description: "Request a visual description with your consent.",
    icon: ImagePlus,
  },
] as const;
export function Explore() {
  return (
    <section className="explore" aria-labelledby="explore-title">
      <h2 id="explore-title">Ways to explore</h2>
      <div className="modeGrid">
        {modes.map((mode) => (
          <a key={mode.id} href={"#reader/" + mode.id}>
            <span className="modeIcon" aria-hidden="true">
              <mode.icon size={20} />
            </span>
            <h3>{mode.title}</h3>
            <p>{mode.description}</p>
            <span className="modeArrow" aria-hidden="true">
              ↗
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
export function Questions() {
  return (
    <section className="questions" aria-labelledby="questions-title">
      <h2 id="questions-title">About the library</h2>
      <details>
        <summary>Where do the answers come from?</summary>
        <p>
          The library searches published editions and returns passages with
          their original PDF page numbers. When the collection lacks evidence,
          the assistant says so.
        </p>
      </details>
      <details>
        <summary>Can I use the library for medical advice?</summary>
        <p>
          Atharv Mitra supports historical study. For a diagnosis or an
          individual treatment decision, consult a qualified healthcare
          professional.
        </p>
      </details>
      <details>
        <summary>Who can see my conversations?</summary>
        <p>
          Reader sessions protect access to your history. You can delete a
          conversation from your workspace. Voice and image features ask for
          consent before uploading media.
        </p>
      </details>
    </section>
  );
}
