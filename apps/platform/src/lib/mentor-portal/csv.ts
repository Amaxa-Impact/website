/** Stops a spreadsheet running a typed "=..." as a formula. */
function neutralize(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function cell(value: string): string {
  const safe = neutralize(value);
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV with a byte-order mark, so Excel reads non-English characters correctly. */
export function toCsv(rows: string[][]): string {
  return `\uFEFF${rows.map((row) => row.map(cell).join(",")).join("\r\n")}`;
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source.charAt(i);
    if (quoted) {
      if (char === '"' && source.charAt(i + 1) === '"') {
        value += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source.charAt(i + 1) === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  if (value !== "" || row.length > 0) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

export function downloadText(
  filename: string,
  content: string,
  type = "text/csv;charset=utf-8",
): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export const GUIDE_COLUMNS = [
  "Session",
  "Title",
  "Objectives",
  "Session prompts",
  "Resources",
  "Post-session activities",
] as const;

export function guideTemplate(): string {
  return toCsv([
    [...GUIDE_COLUMNS],
    [
      "1",
      "Getting to know each other",
      "Build trust",
      "What brought you here?",
      "https://example.org/guide",
      "Share one goal",
    ],
    [
      "2",
      "Active listening",
      "Practise listening",
      "Tell me about a time you felt heard",
      "",
      "Note one thing you learned",
    ],
  ]);
}

export interface GuideRow {
  title: string;
  objectives: string;
  prompts: string;
  resources: string;
  postActivities: string;
}

export interface GuideParseResult {
  sessions: GuideRow[];
  errors: { row: number; message: string }[];
}

/** Reads a filled-in template. Row numbers match what the spreadsheet shows. */
export function parseGuideCsv(text: string): GuideParseResult {
  const rows = parseCsv(text);
  const header = rows[0]?.map((h) => h.trim().toLowerCase()) ?? [];
  const missing = GUIDE_COLUMNS.filter(
    (name) => !header.includes(name.toLowerCase()),
  );
  if (missing.length > 0) {
    return {
      sessions: [],
      errors: [{ row: 1, message: `Missing column: ${missing.join(", ")}` }],
    };
  }
  const at = (row: string[], name: (typeof GUIDE_COLUMNS)[number]) =>
    row[header.indexOf(name.toLowerCase())]?.trim() ?? "";

  const sessions: GuideRow[] = [];
  const errors: GuideParseResult["errors"] = [];
  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    if (row.every((c) => c.trim() === "")) return;
    const expected = sessions.length + errors.length + 1;
    if (Number(at(row, "Session")) !== expected) {
      errors.push({
        row: rowNumber,
        message: `Session number should be ${expected}`,
      });
    } else if (at(row, "Title") === "") {
      errors.push({ row: rowNumber, message: "Title is empty" });
    } else {
      sessions.push({
        title: at(row, "Title"),
        objectives: at(row, "Objectives"),
        prompts: at(row, "Session prompts"),
        resources: at(row, "Resources"),
        postActivities: at(row, "Post-session activities"),
      });
    }
  });
  if (sessions.length === 0 && errors.length === 0) {
    errors.push({ row: 2, message: "The file has no sessions" });
  }
  return { sessions, errors };
}
