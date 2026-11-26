"use client";

import type { MentorType, ProgramRef, Role } from "@/lib/people-csv";
import type { ChangeEvent } from "react";
import { useMemo, useState } from "react";
import { Choice } from "@/components/mentor-portal/shared";
import { groupByProgram, parsePeopleList } from "@/lib/people-csv";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Label } from "@amaxa/ui/label";
import { Textarea } from "@amaxa/ui/textarea";

/** Chosen in the program picker to invite an organization admin instead. */
export const ORGANIZATION_ADMIN = "__organization_admin__";

const MENTOR_TYPES = [
  { value: "both", label: "Both" },
  { value: "soft_skills", label: "Soft skills" },
  { value: "technical", label: "Technical" },
];

const MAX_SHOWN_ERRORS = 5;
const NO_TEAM = "none";

/**
 * Invites people to a program, one at a time or in bulk. Paste emails (one per
 * line) or a CSV; its program, role, team and mentor type columns override the
 * choices above for that row, so a single paste can fill several programs.
 * `programId` fixes the program (Manage Users); without it the person picks one
 * (organization People).
 */
export function InvitePeopleForm({
  workspaceSlug,
  programId,
  onDone,
}: {
  workspaceSlug: string;
  programId?: Id<"programs">;
  onDone: () => void;
}) {
  const options = useQuery(api.programPeople.programOptions, {
    workspaceSlug,
  });
  const invite = useMutation(api.programPeople.invite);
  const inviteAdmin = useMutation(api.workspaceInvitations.createInvitation);
  const [choice, setChoice] = useState<string>(programId ?? "");
  const [role, setRole] = useState<Role>("member");
  const [mentorType, setMentorType] = useState<MentorType>("both");
  const [teamId, setTeamId] = useState(NO_TEAM);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const programs: ProgramRef[] = useMemo(() => options ?? [], [options]);
  const asAdmin = choice === ORGANIZATION_ADMIN;
  const program = programs.find((p) => p.id === choice);

  const parsed = useMemo(
    () =>
      parsePeopleList(text, programs, {
        programId: program?.id ?? null,
        role,
        mentorType: role === "coach" ? mentorType : null,
        teamId: teamId === NO_TEAM ? null : teamId,
      }),
    [text, programs, program, role, mentorType, teamId],
  );
  const adminEmails = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .map((line) => /[^\s,;"]+@[^\s,;"]+/.exec(line)?.[0]?.toLowerCase())
        .filter((email): email is string => email !== undefined),
    [text],
  );

  if (!options) {
    return <p className="text-muted-foreground text-sm">Loading…</p>;
  }

  const count = asAdmin ? new Set(adminEmails).size : parsed.people.length;
  const errors = asAdmin ? [] : parsed.errors;

  const readFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    void file.text().then((content) => setText(content));
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (asAdmin) {
        let sent = 0;
        for (const email of new Set(adminEmails)) {
          try {
            await inviteAdmin({ workspaceSlug, email, role: "admin" });
            sent++;
          } catch {
            // Already invited: leave it, and carry on with the rest.
          }
        }
        toast.success(
          `Invited ${sent} organization admin${sent === 1 ? "" : "s"}`,
        );
        onDone();
        return;
      }
      let invited = 0;
      let added = 0;
      let alreadyIn = 0;
      const invalid: string[] = [];
      for (const group of groupByProgram(parsed.people)) {
        const result = await invite({
          programId: group.programId as Id<"programs">,
          people: group.people.map((p) => ({
            email: p.email,
            role: p.role,
            ...(p.mentorType ? { mentorType: p.mentorType } : {}),
            ...(p.teamId ? { teamId: p.teamId as Id<"projects"> } : {}),
          })),
        });
        invited += result.invited;
        added += result.added;
        alreadyIn += result.alreadyIn;
        invalid.push(...result.invalid);
      }
      const parts = [
        invited > 0 && `${invited} invited`,
        added > 0 && `${added} added`,
        alreadyIn > 0 && `${alreadyIn} already in`,
        parsed.errors.length + invalid.length > 0 &&
          `${parsed.errors.length + invalid.length} skipped`,
        parsed.duplicates > 0 && `${parsed.duplicates} repeated`,
      ].filter(Boolean);
      toast.success(parts.join(", ") || "Nothing to invite");
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send invitations");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {programId === undefined && (
        <div className="space-y-1.5">
          <Label htmlFor="invite-program">Program</Label>
          <Choice
            id="invite-program"
            onChange={(value) => {
              setChoice(value);
              setTeamId(NO_TEAM);
              setRole("member");
            }}
            options={[
              ...programs.map((p) => ({ value: p.id, label: p.name })),
              {
                value: ORGANIZATION_ADMIN,
                label: "No program: organization admin",
              },
            ]}
            placeholder="Choose a program"
            value={choice}
          />
        </div>
      )}

      {program && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <Choice
              id="invite-role"
              onChange={(value) => setRole(value as Role)}
              options={[
                { value: "member", label: program.memberLabel },
                { value: "coach", label: program.coachLabel },
              ]}
              value={role}
            />
          </div>
          {role === "coach" && (
            <div className="space-y-1.5">
              <Label htmlFor="invite-type">Mentor type</Label>
              <Choice
                id="invite-type"
                onChange={(value) => setMentorType(value as MentorType)}
                options={MENTOR_TYPES}
                value={mentorType}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="invite-team">Team</Label>
            <Choice
              id="invite-team"
              onChange={setTeamId}
              options={[
                { value: NO_TEAM, label: "Assign later" },
                ...program.teams.map((t) => ({ value: t.id, label: t.name })),
              ]}
              value={teamId}
            />
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="invite-emails">Emails or CSV</Label>
        <Textarea
          id="invite-emails"
          onChange={(e) => setText(e.target.value)}
          placeholder={
            "ada@example.org\nbo@example.org\n\nor a CSV with columns: email, program, role, team, mentor type"
          }
          rows={8}
          value={text}
        />
        <p className="text-muted-foreground text-xs">
          One email per line, or paste a CSV. Columns named program, role, team
          or mentor type override the choices above for that row, so one paste
          can invite different people to different programs.
        </p>
        <input
          accept=".csv,text/csv,text/plain"
          aria-label="Upload a CSV file"
          className="text-sm"
          onChange={readFile}
          type="file"
        />
      </div>

      {errors.length > 0 && (
        <ul className="text-destructive space-y-0.5 text-xs" role="alert">
          {errors.slice(0, MAX_SHOWN_ERRORS).map((error) => (
            <li key={error.line}>
              Line {error.line}: {error.reason}
            </li>
          ))}
          {errors.length > MAX_SHOWN_ERRORS && (
            <li>…and {errors.length - MAX_SHOWN_ERRORS} more</li>
          )}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm" role="status">
          {count === 0
            ? "No one to invite yet"
            : `${count} ${count === 1 ? "person" : "people"} to invite`}
        </p>
        <div className="flex gap-2">
          <Button onClick={onDone} type="button" variant="ghost">
            Cancel
          </Button>
          <Button disabled={busy || count === 0} type="submit">
            {busy ? "Sending…" : "Send invitations"}
          </Button>
        </div>
      </div>
    </form>
  );
}
