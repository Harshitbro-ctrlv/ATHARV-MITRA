import { isApprovedSourceUrl } from "@atharv/contracts";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Answer({ text }: { text: string }) {
  return (
    <Markdown
      skipHtml
      disallowedElements={["img", "input"]}
      urlTransform={(url, key) => {
        if (key !== "href") return "";
        if (
          isApprovedSourceUrl(url) ||
          url === "https://creativecommons.org/licenses/by-sa/4.0/"
        )
          return url;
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
