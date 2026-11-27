import type { Doc, Id } from "@amaxa/backend/_generated/dataModel";

/**
 * The Program Structure forms: how one part of a session (coaches-only, or for
 * everyone) becomes form fields and goes back to what the backend saves.
 */

type Content = NonNullable<Doc<"programSessions">["coachContent"]>;

export interface ContentForm {
  body: string;
  videoUrl: string;
  linkUrl: string;
  file: { id: Id<"_storage">; name: string } | null;
  resources: { label: string; url: string }[];
}

export const emptyContent = (): ContentForm => ({
  body: "",
  videoUrl: "",
  linkUrl: "",
  file: null,
  resources: [],
});

export function contentToForm(content: Content | undefined): ContentForm {
  return {
    body: content?.body ?? "",
    videoUrl: content?.videoUrl ?? "",
    linkUrl: content?.linkUrl ?? "",
    file: content?.fileStorageId
      ? { id: content.fileStorageId, name: content.fileName ?? "File" }
      : null,
    resources: content?.resources ?? [],
  };
}

/** The backend drops what is blank, so this only leaves out what is unset. */
export function contentToArgs(form: ContentForm) {
  return {
    body: form.body,
    videoUrl: form.videoUrl,
    linkUrl: form.linkUrl,
    ...(form.file
      ? { fileStorageId: form.file.id, fileName: form.file.name }
      : {}),
    resources: form.resources,
  };
}

export type QuestionKind =
  | "short_text"
  | "long_text"
  | "single_choice"
  | "scale"
  | "yes_no"
  | "member"
  | "members";

export interface LogQuestionForm {
  id: string;
  label: string;
  kind: QuestionKind;
  /** One option per line. */
  options: string;
}

export const newQuestion = (): LogQuestionForm => ({
  id: crypto.randomUUID(),
  label: "",
  kind: "long_text",
  options: "",
});

export function questionsToForm(
  questions:
    | {
        id: string;
        label: string;
        kind: QuestionKind;
        options?: string[] | undefined;
      }[]
    | undefined,
): LogQuestionForm[] {
  return (questions ?? []).map((q) => ({
    id: q.id,
    label: q.label,
    kind: q.kind,
    options: (q.options ?? []).join("\n"),
  }));
}

export function questionsToArgs(forms: LogQuestionForm[]) {
  return forms.map((q) => ({
    id: q.id,
    label: q.label,
    kind: q.kind,
    ...(q.kind === "single_choice" ? { options: q.options.split("\n") } : {}),
  }));
}
