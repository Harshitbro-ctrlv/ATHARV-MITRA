import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Answer({ text }: { text: string }) {
  return (
    <Markdown
      skipHtml
      disallowedElements={["img", "input"]}
      urlTransform={(url, key) => {
        if (key !== "href") return "";
        try {
          const link = new URL(url);
          if (link.protocol === "https:" || link.protocol === "http:")
            return link.href;
        } catch {
          // Links in generated text must declare an absolute web destination.
        }
        return "";
      }}
      components={{
        a: ({ href, children }) =>
          href ? (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ) : (
            <span>{children}</span>
          ),
        table: ({ children }) => (
          <div
            className="rd-answer-table"
            tabIndex={0}
            role="region"
            aria-label="Answer table"
          >
            <table>{children}</table>
          </div>
        ),
      }}
      remarkPlugins={[remarkGfm]}
    >
      {text}
    </Markdown>
  );
}
