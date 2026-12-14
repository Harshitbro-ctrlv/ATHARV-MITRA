import { Fragment, type ReactNode } from "react";
import { Platform, Text, View } from "react-native";
import { useTheme, type Colors } from "./ui";

const monoFont = Platform.select({ ios: "Menlo", android: "monospace" });

function renderInline(text: string, colors: Colors): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <Fragment key={key++}>{text.slice(lastIndex, match.index)}</Fragment>,
      );
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <Text key={key++} style={{ fontWeight: "700", color: colors.text }}>
          {token.slice(2, -2)}
        </Text>,
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <Text
          key={key++}
          style={{
            fontFamily: monoFont,
            fontSize: 13.5,
            backgroundColor: colors.codeBg,
            color: colors.text,
          }}
        >
          {" " + token.slice(1, -1) + " "}
        </Text>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <Text key={key++} style={{ fontStyle: "italic", color: colors.text }}>
          {token.slice(1, -1)}
        </Text>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={key++}>{text.slice(lastIndex)}</Fragment>);
  }
  return parts;
}

type Block =
  | { type: "code"; content: string }
  | { type: "heading"; level: number; content: string }
  | { type: "quote"; content: string }
  | { type: "bullet"; marker: string; content: string }
  | { type: "paragraph"; content: string };

function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push({ type: "code", content: codeLines.join("\n") });
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        content: headingMatch[2],
      });
      i++;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: "quote", content: quoteLines.join("\n") });
      continue;
    }

    const bulletMatch = /^([-*•]|\d+\.)\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      blocks.push({
        type: "bullet",
        marker:
          bulletMatch[1] === "-" || bulletMatch[1] === "*"
            ? "•"
            : bulletMatch[1],
        content: bulletMatch[2],
      });
      i++;
      continue;
    }

    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("> ") &&
      !/^([-*•]|\d+\.)\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "paragraph", content: paraLines.join(" ") });
  }

  return blocks;
}

export function MarkdownText({
  content,
  plain = false,
}: {
  content: string;
  plain?: boolean;
}) {
  const { colors } = useTheme();

  if (plain) {
    return (
      <Text
        selectable
        style={{ fontSize: 16, lineHeight: 25, color: colors.text }}
      >
        {content}
      </Text>
    );
  }

  const blocks = parseBlocks(content);
  return (
    <View style={{ gap: 10 }}>
      {blocks.map((block, index) => {
        if (block.type === "code") {
          return (
            <View
              key={index}
              style={{
                backgroundColor: colors.codeBg,
                borderRadius: 12,
                padding: 12,
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <Text
                selectable
                style={{
                  fontFamily: monoFont,
                  fontSize: 13,
                  lineHeight: 20,
                  color: colors.text,
                }}
              >
                {block.content}
              </Text>
            </View>
          );
        }

        if (block.type === "heading") {
          const fontSize =
            block.level === 1 ? 20 : block.level === 2 ? 18 : 16.5;
          return (
            <Text
              key={index}
              selectable
              style={{
                fontSize,
                fontWeight: "700",
                lineHeight: fontSize + 7,
                color: colors.text,
                marginTop: index > 0 ? 4 : 0,
              }}
            >
              {renderInline(block.content, colors)}
            </Text>
          );
        }

        if (block.type === "quote") {
          return (
            <View
              key={index}
              style={{
                borderLeftWidth: 3,
                borderLeftColor: colors.line,
                paddingLeft: 12,
                paddingVertical: 2,
              }}
            >
              <Text
                selectable
                style={{
                  fontSize: 15.5,
                  lineHeight: 24,
                  color: colors.muted,
                  fontStyle: "italic",
                }}
              >
                {renderInline(block.content, colors)}
              </Text>
            </View>
          );
        }

        if (block.type === "bullet") {
          return (
            <View
              key={index}
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                gap: 8,
                paddingLeft: 4,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  lineHeight: 25,
                  color: colors.muted,
                  minWidth: 14,
                }}
              >
                {block.marker}
              </Text>
              <Text
                selectable
                style={{
                  flex: 1,
                  fontSize: 16,
                  lineHeight: 25,
                  color: colors.text,
                }}
              >
                {renderInline(block.content, colors)}
              </Text>
            </View>
          );
        }

        return (
          <Text
            key={index}
            selectable
            style={{ fontSize: 16, lineHeight: 25, color: colors.text }}
          >
            {renderInline(block.content, colors)}
          </Text>
        );
      })}
    </View>
  );
}
