/**
 * The light formatting allowed in training sessions and guides. Plain text
 * still works as it always did; these markers add structure:
 *
 *   # Heading        ## Smaller heading
 *   - bullet         1. numbered
 *   [ ] to do        [x] done
 *   **bold**         [words](https://link)   https://bare-link
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "bold"; text: string }
  | { type: "link"; text: string; href: string };

export type Block =
  | { type: "heading"; level: 1 | 2; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "checklist"; items: { checked: boolean; text: string }[] };

// [label](https://…) | **bold** | bare https://…
const INLINE =
  /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*]+)\*\*|(https?:\/\/[^\s<>]+)/g;
const TRAILING_PUNCTUATION = /[.,;:!?)]+$/;

export function parseInline(line: string): Inline[] {
  const parts: Inline[] = [];
  let last = 0;
  const pushText = (text: string) => {
    if (text !== "") parts.push({ type: "text", text });
  };
  for (const match of line.matchAll(INLINE)) {
    const index = match.index;
    pushText(line.slice(last, index));
    const [whole, label, labelHref, bold, bare] = match;
    if (label !== undefined && labelHref !== undefined) {
      parts.push({ type: "link", text: label, href: labelHref });
      last = index + whole.length;
    } else if (bold !== undefined) {
      parts.push({ type: "bold", text: bold });
      last = index + whole.length;
    } else if (bare !== undefined) {
      const trimmed = bare.replace(TRAILING_PUNCTUATION, "");
      parts.push({ type: "link", text: trimmed, href: trimmed });
      last = index + trimmed.length;
    }
  }
  pushText(line.slice(last));
  return parts;
}

const HEADING = /^(#{1,2}) (.+)$/;
const BULLET = /^[-*] (.+)$/;
const NUMBERED = /^\d+\. (.+)$/;
const CHECK = /^\[( |x|X)\] (.+)$/;

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  // The paragraph still collecting lines; any other line or a blank one ends it.
  let paragraph: Extract<Block, { type: "paragraph" }> | null = null;

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (line.trim() === "") {
      paragraph = null;
      continue;
    }
    const last = blocks.at(-1);
    const heading = HEADING.exec(line);
    const check = CHECK.exec(line);
    const bullet = BULLET.exec(line);
    const numbered = NUMBERED.exec(line);

    if (heading?.[1] && heading[2]) {
      paragraph = null;
      blocks.push({
        type: "heading",
        level: heading[1].length === 1 ? 1 : 2,
        text: heading[2],
      });
    } else if (check?.[2]) {
      paragraph = null;
      const item = { checked: check[1] !== " ", text: check[2] };
      if (last?.type === "checklist") last.items.push(item);
      else blocks.push({ type: "checklist", items: [item] });
    } else if (bullet?.[1]) {
      paragraph = null;
      if (last?.type === "list" && !last.ordered) last.items.push(bullet[1]);
      else blocks.push({ type: "list", ordered: false, items: [bullet[1]] });
    } else if (numbered?.[1]) {
      paragraph = null;
      if (last?.type === "list" && last.ordered) last.items.push(numbered[1]);
      else blocks.push({ type: "list", ordered: true, items: [numbered[1]] });
    } else if (paragraph) {
      paragraph.lines.push(line);
    } else {
      paragraph = { type: "paragraph", lines: [line] };
      blocks.push(paragraph);
    }
  }
  return blocks;
}
