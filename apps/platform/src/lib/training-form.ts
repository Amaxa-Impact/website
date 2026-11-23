import type { Doc, Id } from "@amaxa/backend/_generated/dataModel";

/**
 * The Training Hub session form: how a saved session becomes form fields (all
 * text, as inputs hold it) and how the fields become what the backend saves.
 * Blank fields are simply left out; the backend does the real checking and says
 * what is wrong.
 */

type Module = Doc<"mentorOnboardingModules">;
type Track = Module["tracks"][number];

export type QuestionType = "single" | "multi" | "order";

export interface QuestionForm {
  question: string;
  scenario: string;
  type: QuestionType;
  /** One answer per line. */
  options: string;
  /** Position (in the lines above) of the correct answer, for `single`. */
  correct: number;
  /** Positions of the correct answers, for `multi`. */
  correctMulti: number[];
  explanation: string;
}

export interface SessionForm {
  title: string;
  tracks: Track[];
  body: string;
  videoUrl: string;
  isRecording: boolean;
  linkUrl: string;
  file: { id: Id<"_storage">; name: string } | null;
  kind: "self_paced" | "live";
  startsAt: string;
  endsAt: string;
  joinUrl: string;
  location: string;
  resources: { label: string; url: string }[];
  estimatedMinutes: string;
  required: boolean;
  requiresPrevious: boolean;
  dueMode: "none" | "date" | "offset";
  dueDate: string;
  dueOffsetDays: string;
  quiz: QuestionForm[];
  passMark: string;
  hasHomework: boolean;
  homeworkInstructions: string;
  homeworkKind: "text" | "link" | "file";
  signOff: string;
  policyIds: Id<"trainingPolicies">[];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** A time in ms as the value of a datetime-local input (local time). */
export function toLocalInput(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A datetime-local value as ms, or undefined when empty or not a date. */
export function fromLocalInput(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? undefined : ms;
}

export function emptyQuestion(): QuestionForm {
  return {
    question: "",
    scenario: "",
    type: "single",
    options: "\n",
    correct: 0,
    correctMulti: [],
    explanation: "",
  };
}

export function emptyForm(): SessionForm {
  return {
    title: "",
    tracks: ["soft_skills", "technical"],
    body: "",
    videoUrl: "",
    isRecording: false,
    linkUrl: "",
    file: null,
    kind: "self_paced",
    startsAt: "",
    endsAt: "",
    joinUrl: "",
    location: "",
    resources: [],
    estimatedMinutes: "",
    required: true,
    requiresPrevious: false,
    dueMode: "none",
    dueDate: "",
    dueOffsetDays: "",
    quiz: [],
    passMark: "",
    hasHomework: false,
    homeworkInstructions: "",
    homeworkKind: "text",
    signOff: "",
    policyIds: [],
  };
}

export function formFromModule(module: Module): SessionForm {
  return {
    title: module.title,
    tracks: module.tracks,
    body: module.body ?? "",
    videoUrl: module.videoUrl ?? "",
    isRecording: module.isRecording ?? false,
    linkUrl: module.linkUrl ?? "",
    file: module.fileStorageId
      ? { id: module.fileStorageId, name: module.fileName ?? "File" }
      : null,
    kind: module.kind ?? "self_paced",
    startsAt: module.live ? toLocalInput(module.live.startsAt) : "",
    endsAt: module.live?.endsAt ? toLocalInput(module.live.endsAt) : "",
    joinUrl: module.live?.joinUrl ?? "",
    location: module.live?.location ?? "",
    resources: module.resources ?? [],
    estimatedMinutes:
      module.estimatedMinutes === undefined
        ? ""
        : String(module.estimatedMinutes),
    required: module.required ?? true,
    requiresPrevious: module.requiresPrevious ?? false,
    dueMode:
      module.dueDate !== undefined
        ? "date"
        : module.dueOffsetDays !== undefined
          ? "offset"
          : "none",
    dueDate: module.dueDate ?? "",
    dueOffsetDays:
      module.dueOffsetDays === undefined ? "" : String(module.dueOffsetDays),
    quiz: (module.quiz ?? []).map((q) => ({
      question: q.question,
      scenario: q.scenario ?? "",
      type: q.type ?? "single",
      options: q.options.join("\n"),
      correct: q.correctIndex,
      correctMulti: q.correctIndexes ?? [],
      explanation: q.explanation ?? "",
    })),
    passMark:
      module.passMarkPercent === undefined
        ? ""
        : String(module.passMarkPercent),
    hasHomework: module.assignment !== undefined,
    homeworkInstructions: module.assignment?.instructions ?? "",
    homeworkKind: module.assignment?.kind ?? "text",
    signOff: module.signOffStatement ?? "",
    policyIds: module.policyIds ?? [],
  };
}

function numberOrUndefined(text: string): number | undefined {
  return text.trim() === "" ? undefined : Number(text);
}

/** What the backend's saveModule takes (without the program or module id). */
export function formToArgs(form: SessionForm) {
  const startsAt =
    form.kind === "live" ? fromLocalInput(form.startsAt) : undefined;
  const endsAt = fromLocalInput(form.endsAt);
  const minutes = numberOrUndefined(form.estimatedMinutes);
  const offset =
    form.dueMode === "offset"
      ? numberOrUndefined(form.dueOffsetDays)
      : undefined;
  const passMark = numberOrUndefined(form.passMark);
  return {
    title: form.title,
    tracks: form.tracks,
    body: form.body,
    videoUrl: form.videoUrl,
    isRecording: form.isRecording,
    linkUrl: form.linkUrl,
    ...(form.file
      ? { fileStorageId: form.file.id, fileName: form.file.name }
      : {}),
    kind: form.kind,
    ...(startsAt !== undefined
      ? {
          live: {
            startsAt,
            ...(endsAt !== undefined ? { endsAt } : {}),
            ...(form.joinUrl.trim() ? { joinUrl: form.joinUrl } : {}),
            ...(form.location.trim() ? { location: form.location } : {}),
          },
        }
      : {}),
    resources: form.resources,
    ...(minutes !== undefined ? { estimatedMinutes: minutes } : {}),
    required: form.required,
    requiresPrevious: form.requiresPrevious,
    ...(form.dueMode === "date" && form.dueDate !== ""
      ? { dueDate: form.dueDate }
      : {}),
    ...(offset !== undefined ? { dueOffsetDays: offset } : {}),
    quiz: form.quiz.map((q) => ({
      question: q.question,
      options: q.options.split("\n"),
      correctIndex: q.type === "multi" ? (q.correctMulti[0] ?? 0) : q.correct,
      type: q.type,
      ...(q.type === "multi" ? { correctIndexes: q.correctMulti } : {}),
      ...(q.explanation.trim() ? { explanation: q.explanation } : {}),
      ...(q.scenario.trim() ? { scenario: q.scenario } : {}),
    })),
    ...(passMark !== undefined ? { passMarkPercent: passMark } : {}),
    ...(form.hasHomework
      ? {
          assignment: {
            instructions: form.homeworkInstructions,
            kind: form.homeworkKind,
          },
        }
      : {}),
    ...(form.signOff.trim() ? { signOffStatement: form.signOff } : {}),
    policyIds: form.policyIds,
  };
}
