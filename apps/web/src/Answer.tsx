import { isApprovedSourceUrl } from "@atharv/contracts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Copy, Check } from "lucide-react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

function AnswerTable({ children, hi }: { children: ReactNode; hi: boolean }) {
  const table = useRef<HTMLTableElement>(null);
  const [status, setStatus] = useState<"idle" | "pending" | "copied" | "error">(
    "idle",
  );
  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copyTable() {
    if (!table.current) return;
    setStatus("pending");
    const text = Array.from(table.current.rows, (row) =>
      Array.from(row.cells, (cell) =>
        cell.innerText.replace(/[\t\r\n]+/g, " ").trim(),
      ).join("\t"),
    ).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="rd-answer-table">
      <div className="rd-table-toolbar">
        {status === "error" && (
          <span role="alert">
            {hi ? "तालिका कॉपी नहीं हो सकी।" : "Could not copy table."}
          </span>
        )}
        <button
          type="button"
          className="rd-table-copy"
          disabled={status === "pending" || status === "copied"}
          onClick={() => void copyTable()}
        >
          {status === "copied" ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          {status === "copied"
            ? hi
              ? "कॉपी हुई"
              : "Copied"
            : hi
              ? "तालिका कॉपी करें"
              : "Copy table"}
        </button>
      </div>
      <div
        className="rd-answer-table-scroll"
        tabIndex={0}
        role="region"
        aria-label={hi ? "उत्तर की तालिका" : "Answer table"}
      >
        <table ref={table}>{children}</table>
      </div>
    </div>
  );
}

export default function Answer({
  text,
  language = "en",
}: {
  text: string;
  language?: "en" | "hi";
}) {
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
          <AnswerTable hi={language === "hi"}>{children}</AnswerTable>
        ),
      }}
      remarkPlugins={[remarkGfm]}
    >
      {text}
    </Markdown>
  );
}
