import { isApprovedSourceUrl } from "@atharv/contracts";
import { Fragment, useState, type ReactNode } from "react";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useCopyFeedback } from "./chatControls";
import { useCopy } from "./session";
import { useTheme, type Colors } from "./ui";

const monoFont = Platform.select({ ios: "Menlo", android: "monospace" });

function renderInline(text: string, colors: Colors): ReactNode[] {
  const parts: ReactNode[] = [];
  const pattern =
    /(\[[^\]]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s<>()]+|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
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
    const link = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(token);
    if (link || token.startsWith("https://")) {
      const href = link?.[2] ?? token;
      if (
        !isApprovedSourceUrl(href) &&
        href !== "https://creativecommons.org/licenses/by-sa/4.0/"
      ) {
        parts.push(<Fragment key={key++}>{link?.[1] ?? token}</Fragment>);
        lastIndex = match.index + token.length;
        continue;
      }
      parts.push(
        <Text
          key={key++}
          accessibilityRole="link"
          onPress={() => void Linking.openURL(href).catch(() => undefined)}
          style={{ color: colors.accent, textDecorationLine: "underline" }}
        >
          {link?.[1] ?? token}
        </Text>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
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
  | { type: "table"; headers: string[]; rows: string[][] }
  | { type: "paragraph"; content: string };

function splitRow(row: string) {
  let content = row.trim().replace(/^\|/, "");
  if (content.endsWith("|") && !content.endsWith("\\|"))
    content = content.slice(0, -1);
  const cells: string[] = [];
  let cell = "";
  for (let index = 0; index < content.length; index++) {
    const character = content[index];
    if (character === "\\" && content[index + 1] === "|") {
      cell += "|";
      index++;
    } else if (character === "|") {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += character;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function isTable(lines: string[], index: number) {
  return (
    lines[index].includes("|") &&
    !!lines[index + 1] &&
    (splitRow(lines[index + 1]).length > 1 || lines[index + 1].includes("|")) &&
    splitRow(lines[index]).length === splitRow(lines[index + 1]).length &&
    splitRow(lines[index + 1]).every((cell) => /^:?-+:?$/.test(cell))
  );
}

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

    if (isTable(lines, i)) {
      const headers = splitRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) {
        rows.push(splitRow(lines[i++]));
      }
      blocks.push({ type: "table", headers, rows });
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
      !isTable(lines, i) &&
      !/^([-*•]|\d+\.)\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: "paragraph", content: paraLines.join(" ") });
  }

  return blocks;
}

function plainCell(value: string) {
  return value
    .replace(/\[([^\]]+)\]\(https:\/\/[^\s)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g, "$1$2$3")
    .replace(/[\t\r\n]+/g, " ")
    .trim();
}

function MarkdownTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: string[][];
}) {
  const { colors } = useTheme();
  const t = useCopy();
  const { width, fontScale } = useWindowDimensions();
  const [measured, setMeasured] = useState(0);
  const copy = useCopyFeedback(
    t("Could not copy this table.", "तालिका कॉपी नहीं हो सकी।"),
  );
  const data = [headers, ...rows].map((row) =>
    headers.map((_, column) => row[column] ?? ""),
  );
  const plain = data.map((row) => row.map(plainCell));
  const lengths = headers.map((_, column) =>
    Math.max(1, ...plain.map((row) => Array.from(row[column]).length)),
  );
  const scale = Math.max(1, Math.min(fontScale, 1.8));
  const minimums = lengths.map((length) => (length > 34 ? 132 : 88) * scale);
  const minimumWidth = minimums.reduce((sum, column) => sum + column, 0);
  const available = Math.max(
    1,
    (measured || Math.min(width, 720) - 36) - 2 * StyleSheet.hairlineWidth,
  );
  const extra = Math.max(0, available - minimumWidth);
  const weights = lengths.map((length) => Math.sqrt(length));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const widths = minimums.map(
    (minimum, column) => minimum + (extra * weights[column]) / totalWeight,
  );
  const overflow = minimumWidth > available + 1;
  const copied = copy.isSuccess;

  const grid = (
    <View style={{ width: Math.max(available, minimumWidth) }}>
      {data.map((row, rowIndex) => (
        <View
          key={rowIndex}
          style={{
            flexDirection: "row",
            alignItems: "stretch",
            backgroundColor: rowIndex === 0 ? colors.surface : colors.card,
            borderBottomWidth:
              rowIndex === data.length - 1 ? 0 : StyleSheet.hairlineWidth,
            borderColor: colors.line,
          }}
        >
          {row.map((cell, column) => (
            <View
              key={column}
              style={{
                width: widths[column],
                paddingHorizontal: 12,
                paddingVertical: 11,
                borderRightWidth:
                  column === headers.length - 1 ? 0 : StyleSheet.hairlineWidth,
                borderColor: colors.line,
              }}
            >
              <Text
                selectable
                style={{
                  color: colors.text,
                  fontWeight: rowIndex === 0 ? "700" : "400",
                  fontSize: 15,
                  lineHeight: 22,
                }}
              >
                {renderInline(cell, colors)}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
  return (
    <View
      onLayout={(event) => setMeasured(event.nativeEvent.layout.width)}
      style={{
        width: "100%",
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.line,
        borderRadius: 12,
        backgroundColor: colors.card,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "flex-end",
          paddingHorizontal: 10,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: colors.line,
        }}
      >
        {copy.isError && (
          <Text
            accessibilityRole="alert"
            style={{ flex: 1, color: colors.error, fontSize: 12 }}
          >
            {t("Could not copy table", "तालिका कॉपी नहीं हो सकी")}
          </Text>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            copied
              ? t("Table copied", "तालिका कॉपी हुई")
              : t("Copy table", "तालिका कॉपी करें")
          }
          disabled={copy.isPending || copied}
          onPress={() =>
            copy.mutate(plain.map((row) => row.join("\t")).join("\n"))
          }
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            minHeight: 44,
            paddingHorizontal: 5,
            opacity: pressed ? 0.65 : 1,
          })}
        >
          <Feather
            name={copied ? "check" : "copy"}
            size={16}
            color={copied ? colors.accent : colors.muted}
          />
          <Text
            style={{
              color: copied ? colors.accent : colors.muted,
              fontSize: 13,
              fontWeight: "600",
            }}
          >
            {copied
              ? t("Copied", "कॉपी हुई")
              : t("Copy table", "तालिका कॉपी करें")}
          </Text>
        </Pressable>
      </View>
      {overflow ? (
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator
        >
          {grid}
        </ScrollView>
      ) : (
        grid
      )}
    </View>
  );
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
        if (block.type === "table") {
          return (
            <MarkdownTable
              key={index}
              headers={block.headers}
              rows={block.rows}
            />
          );
        }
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
