"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

import type { Id } from "@amaxa/backend/_generated/dataModel";
import { api } from "@amaxa/backend/_generated/api";
import { Button } from "@amaxa/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@amaxa/ui/card";
import { Checkbox } from "@amaxa/ui/checkbox";
import { Input } from "@amaxa/ui/input";
import { Label } from "@amaxa/ui/label";
import { Skeleton } from "@amaxa/ui/skeleton";
import { Textarea } from "@amaxa/ui/textarea";

import { EmptyState, notify, PageHeader, usePortal } from "../shared";

type Person = NonNullable<
  ReturnType<typeof useQuery<typeof api.mentorPortal.participants.list>>
>["participants"][number];

/** "Amira, K, Cohort 3" per line. Returns the people and any bad lines. */
export function parsePeople(text: string) {
  const people: {
    firstName: string;
    lastInitial: string;
    cohort?: string;
  }[] = [];
  const bad: string[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    const [firstName = "", lastInitial = "", cohort = ""] = line
      .split(",")
      .map((part) => part.trim());
    if (firstName === "" || [...lastInitial.replace(/\.$/, "")].length !== 1) {
      bad.push(line.trim());
    } else {
      people.push({
        firstName,
        lastInitial,
        ...(cohort ? { cohort } : {}),
      });
    }
  }
  return { people, bad };
}

function AddPeople() {
  const { projectId } = usePortal();
  const createMany = useMutation(api.mentorPortal.participants.createMany);
  const [text, setText] = useState("");
  const [bad, setBad] = useState<string[]>([]);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Add mentees</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = parsePeople(text);
            setBad(parsed.bad);
            if (parsed.bad.length > 0 || parsed.people.length === 0) return;
            void notify(
              createMany({ projectId, people: parsed.people }),
              `Added ${parsed.people.length} mentee${parsed.people.length === 1 ? "" : "s"}`,
            ).then((ok) => ok && setText(""));
          }}
        >
          <Label htmlFor="people-text">
            One per line: first name, last initial, cohort (optional)
          </Label>
          <Textarea
            id="people-text"
            onChange={(e) => setText(e.target.value)}
            placeholder={"Amira, K, Cohort 3\nBilal, S"}
            value={text}
          />
          <p className="text-muted-foreground text-xs">
            First name and last initial only. Please don't add phone numbers,
            nationality or legal status.
          </p>
          {bad.length > 0 && (
            <p className="text-destructive text-sm" role="alert">
              Fix these lines (nothing was saved): {bad.join("; ")}
            </p>
          )}
          <Button type="submit" variant="outline">
            Add
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function CreateGroup({ people }: { people: Person[] }) {
  const { projectId } = usePortal();
  const createGroup = useMutation(api.mentorPortal.participants.createGroup);
  const [name, setName] = useState("");
  const [members, setMembers] = useState<Id<"participants">[]>([]);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void notify(
          createGroup({ projectId, name, memberIds: members }),
          "Group created",
        ).then((ok) => {
          if (ok) {
            setName("");
            setMembers([]);
          }
        });
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="group-name">New group name</Label>
        <Input
          id="group-name"
          onChange={(e) => setName(e.target.value)}
          required
          value={name}
        />
      </div>
      <fieldset className="grid gap-1.5 sm:grid-cols-2">
        <legend className="mb-1 text-sm font-medium">Members</legend>
        {people.map((p) => {
          const id = `group-${p._id}`;
          return (
            <div className="flex items-center gap-2" key={p._id}>
              <Checkbox
                checked={members.includes(p._id)}
                id={id}
                onCheckedChange={(on) =>
                  setMembers(
                    on
                      ? [...members, p._id]
                      : members.filter((m) => m !== p._id),
                  )
                }
              />
              <Label htmlFor={id}>
                {p.firstName} {p.lastInitial}.
              </Label>
            </div>
          );
        })}
      </fieldset>
      <Button disabled={members.length === 0} type="submit" variant="outline">
        Create group
      </Button>
    </form>
  );
}

export function AdminPeople() {
  const { projectId } = usePortal();
  const data = useQuery(api.mentorPortal.participants.list, { projectId });
  const archive = useMutation(api.mentorPortal.participants.archive);
  const archiveGroup = useMutation(api.mentorPortal.participants.archiveGroup);

  if (!data) {
    return <Skeleton className="h-48 w-full" />;
  }
  const name = (id: Id<"participants">) => {
    const p = data.participants.find((x) => x._id === id);
    return p ? `${p.firstName} ${p.lastInitial}.` : "Archived";
  };

  return (
    <>
      <PageHeader title="Mentees and groups" />
      <AddPeople />
      <div className="grid gap-5 md:grid-cols-2">
        <section aria-labelledby="mentees" className="space-y-2">
          <h2 className="font-semibold" id="mentees">
            Mentees ({data.participants.length})
          </h2>
          {data.participants.length === 0 ? (
            <EmptyState>No mentees yet.</EmptyState>
          ) : (
            <ul className="bg-card divide-y rounded-xl border">
              {data.participants.map((p) => (
                <li
                  className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm"
                  key={p._id}
                >
                  <span className="min-w-0">
                    {p.firstName} {p.lastInitial}.
                    {p.cohort && (
                      <span className="text-muted-foreground">
                        {" "}
                        · {p.cohort}
                      </span>
                    )}
                  </span>
                  <Button
                    aria-label={`Archive ${p.firstName} ${p.lastInitial}.`}
                    onClick={() =>
                      void notify(
                        archive({ projectId, participantId: p._id }),
                        "Mentee archived",
                      )
                    }
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Archive
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="groups" className="space-y-3">
          <h2 className="font-semibold" id="groups">
            Groups ({data.groups.length})
          </h2>
          {data.groups.length > 0 && (
            <ul className="bg-card divide-y rounded-xl border">
              {data.groups.map((g) => (
                <li
                  className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm"
                  key={g._id}
                >
                  <span className="min-w-0">
                    <span className="font-medium">{g.name}</span>
                    <span className="text-muted-foreground block text-xs">
                      {g.memberIds.map(name).join(", ")}
                    </span>
                  </span>
                  <Button
                    aria-label={`Archive ${g.name}`}
                    onClick={() =>
                      void notify(
                        archiveGroup({ projectId, groupId: g._id }),
                        "Group archived",
                      )
                    }
                    size="sm"
                    type="button"
                    variant="ghost"
                  >
                    Archive
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {data.participants.length > 0 && (
            <CreateGroup people={data.participants} />
          )}
        </section>
      </div>
    </>
  );
}
