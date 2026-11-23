import { describe, expect, it } from "vitest";

import type { QuizQuestion } from "../mentorPortal/trainingRules";
import {
  addDays,
  chainBuilt,
  cohortStarted,
  daysUntil,
  dueDateFor,
  hasRequirements,
  isCorrect,
  isOverdue,
  lockedSessions,
  missingRequirements,
  presentationOrder,
  quizPassed,
  readinessState,
  remindersFor,
  scoreQuiz,
  withinLastWeek,
} from "../mentorPortal/trainingRules";

describe("addDays", () => {
  it("moves a calendar date forward and back, across month and year ends", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
    expect(addDays("2026-09-01", 0)).toBe("2026-09-01");
  });
});

describe("dueDateFor", () => {
  it("uses a fixed date when there is one", () => {
    expect(dueDateFor({ dueDate: "2026-10-01" }, "2026-09-01")).toBe(
      "2026-10-01",
    );
  });

  it("counts days from the program start, before or after", () => {
    expect(dueDateFor({ dueOffsetDays: -7 }, "2026-09-14")).toBe("2026-09-07");
    expect(dueDateFor({ dueOffsetDays: 14 }, "2026-09-14")).toBe("2026-09-28");
    expect(dueDateFor({ dueOffsetDays: 0 }, "2026-09-14")).toBe("2026-09-14");
  });

  it("lets a fixed date win over a relative one", () => {
    expect(
      dueDateFor({ dueDate: "2026-10-01", dueOffsetDays: -7 }, "2026-09-14"),
    ).toBe("2026-10-01");
  });

  it("has no due date when there is no deadline, or no start to count from", () => {
    expect(dueDateFor({}, "2026-09-14")).toBeNull();
    expect(dueDateFor({ dueOffsetDays: -7 }, undefined)).toBeNull();
    expect(dueDateFor({ dueDate: "soon" }, undefined)).toBeNull();
  });
});

describe("isOverdue", () => {
  it("is overdue the day after the due date, not on it", () => {
    expect(isOverdue("2026-10-01", "2026-10-01", false)).toBe(false);
    expect(isOverdue("2026-10-01", "2026-10-02", false)).toBe(true);
  });

  it("is never overdue when done or without a due date", () => {
    expect(isOverdue("2026-10-01", "2026-12-01", true)).toBe(false);
    expect(isOverdue(null, "2026-12-01", false)).toBe(false);
  });
});

describe("cohortStarted", () => {
  it("starts on the start date", () => {
    expect(cohortStarted("2026-09-14", "2026-09-13")).toBe(false);
    expect(cohortStarted("2026-09-14", "2026-09-14")).toBe(true);
    expect(cohortStarted("2026-09-14", "2026-10-01")).toBe(true);
  });

  it("has not started when there is no start date", () => {
    expect(cohortStarted(undefined, "2026-10-01")).toBe(false);
  });
});

const single: QuizQuestion = {
  question: "Q",
  options: ["a", "b", "c"],
  correctIndex: 1,
};
const multi: QuizQuestion = {
  question: "Q",
  options: ["a", "b", "c", "d"],
  correctIndex: 0,
  type: "multi",
  correctIndexes: [0, 2],
};
const order: QuizQuestion = {
  question: "Q",
  options: ["x", "y", "z"],
  correctIndex: 0,
  type: "order",
  correctOrder: [2, 0, 1],
};

describe("isCorrect", () => {
  it("single: exactly the right option", () => {
    expect(isCorrect(single, 1)).toBe(true);
    expect(isCorrect(single, 0)).toBe(false);
    expect(isCorrect(single, undefined)).toBe(false);
    expect(isCorrect(single, [1])).toBe(false);
  });

  it("multi: the whole set, in any order, and nothing extra", () => {
    expect(isCorrect(multi, [2, 0])).toBe(true);
    expect(isCorrect(multi, [0])).toBe(false);
    expect(isCorrect(multi, [0, 1, 2])).toBe(false);
    expect(isCorrect(multi, [0, 0])).toBe(false);
    expect(isCorrect(multi, 0)).toBe(false);
    expect(isCorrect(multi, [])).toBe(false);
  });

  it("order: exactly the right sequence", () => {
    expect(isCorrect(order, [2, 0, 1])).toBe(true);
    expect(isCorrect(order, [0, 1, 2])).toBe(false);
    expect(isCorrect(order, [2, 0])).toBe(false);
    expect(isCorrect(order, 2)).toBe(false);
  });

  it("treats a question with no type as single", () => {
    expect(isCorrect({ ...single, type: undefined }, 1)).toBe(true);
  });
});

describe("scoreQuiz", () => {
  it("scores a mixed quiz and says which were right", () => {
    expect(scoreQuiz([single, multi, order], [1, [0, 2], [0, 1, 2]])).toEqual({
      score: 2,
      total: 3,
      results: [true, true, false],
    });
  });

  it("counts unanswered questions as wrong", () => {
    expect(scoreQuiz([single, multi], [1]).results).toEqual([true, false]);
  });
});

describe("quizPassed", () => {
  it("passes anything when there is no pass mark", () => {
    expect(quizPassed(0, 5, undefined)).toBe(true);
  });

  it("needs the percentage, meeting it exactly counts", () => {
    expect(quizPassed(4, 5, 80)).toBe(true);
    expect(quizPassed(3, 5, 80)).toBe(false);
    expect(quizPassed(5, 5, 100)).toBe(true);
    expect(quizPassed(4, 5, 100)).toBe(false);
  });

  it("an empty quiz cannot fail", () => {
    expect(quizPassed(0, 0, 80)).toBe(true);
  });
});

describe("missingRequirements", () => {
  const plain = {
    hasQuiz: false,
    needsHomework: false,
    needsSignOff: false,
    isLive: false,
    hasRecording: false,
  };
  const nothingDone = {
    homeworkSubmitted: false,
    signedOff: false,
    attended: false,
    watchedRecording: false,
  };

  it("a plain session needs nothing", () => {
    expect(missingRequirements(plain, nothingDone)).toEqual([]);
  });

  it("asks for each thing that is configured and not yet done", () => {
    const all = {
      hasQuiz: true,
      passMarkPercent: 80,
      needsHomework: true,
      needsSignOff: true,
      isLive: true,
      hasRecording: false,
    };
    expect(missingRequirements(all, nothingDone)).toEqual([
      "pass the knowledge check (80% to pass)",
      "submit the homework",
      "sign off",
      "attend the live session",
    ]);
  });

  it("a knowledge check with no pass mark only needs to be taken", () => {
    const req = { ...plain, hasQuiz: true };
    expect(missingRequirements(req, nothingDone)).toEqual([
      "take the knowledge check",
    ]);
    expect(
      missingRequirements(req, { ...nothingDone, bestScore: 0, quizTotal: 3 }),
    ).toEqual([]);
  });

  it("a failed attempt does not satisfy a pass mark, a passing one does", () => {
    const req = { ...plain, hasQuiz: true, passMarkPercent: 80 };
    expect(
      missingRequirements(req, { ...nothingDone, bestScore: 2, quizTotal: 5 }),
    ).toHaveLength(1);
    expect(
      missingRequirements(req, { ...nothingDone, bestScore: 4, quizTotal: 5 }),
    ).toEqual([]);
  });

  it("a live session is met by attending, or by the recording when there is one", () => {
    const live = { ...plain, isLive: true };
    expect(
      missingRequirements(live, { ...nothingDone, watchedRecording: true }),
    ).toEqual(["attend the live session"]);
    const withRecording = { ...live, hasRecording: true };
    expect(missingRequirements(withRecording, nothingDone)).toEqual([
      "attend the live session or watch the recording",
    ]);
    expect(
      missingRequirements(withRecording, {
        ...nothingDone,
        watchedRecording: true,
      }),
    ).toEqual([]);
    expect(
      missingRequirements(live, { ...nothingDone, attended: true }),
    ).toEqual([]);
  });
});

describe("lockedSessions", () => {
  const s = (id: string, extra = {}) => ({ id, ...extra });

  it("locks a session behind the first earlier required one that is not done", () => {
    const ordered = [
      s("1"),
      s("2", { requiresPrevious: true }),
      s("3", { requiresPrevious: true }),
    ];
    expect([...lockedSessions(ordered, new Set())]).toEqual(["2", "3"]);
    expect([...lockedSessions(ordered, new Set(["1"]))]).toEqual(["3"]);
    expect([...lockedSessions(ordered, new Set(["1", "2"]))]).toEqual([]);
  });

  it("does not lock sessions that do not ask for it", () => {
    const ordered = [s("1"), s("2"), s("3", { requiresPrevious: true })];
    expect([...lockedSessions(ordered, new Set())]).toEqual(["3"]);
  });

  it("an optional earlier session never blocks", () => {
    const ordered = [
      s("1", { required: false }),
      s("2", { requiresPrevious: true }),
    ];
    expect([...lockedSessions(ordered, new Set())]).toEqual([]);
  });

  it("the first session is never locked", () => {
    expect([
      ...lockedSessions([s("1", { requiresPrevious: true })], new Set()),
    ]).toEqual([]);
  });

  it("a session is not locked by one that comes after it", () => {
    const ordered = [s("1", { requiresPrevious: true }), s("2")];
    expect([...lockedSessions(ordered, new Set())]).toEqual([]);
  });
});

describe("presentationOrder", () => {
  it("is a permutation of the positions, the same every time for the same seed", () => {
    const a = presentationOrder(5, "seed");
    expect([...a].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(presentationOrder(5, "seed")).toEqual(a);
  });

  it("is never already in the right order, so the answer is not given away", () => {
    for (let n = 2; n <= 6; n++) {
      for (const seed of ["a", "b", "c", "d", "e", "f", "g"]) {
        expect(presentationOrder(n, seed)).not.toEqual(
          Array.from({ length: n }, (_, i) => i),
        );
      }
    }
  });

  it("differs between seeds, at least sometimes", () => {
    const seen = new Set(
      ["a", "b", "c", "d", "e", "f"].map((s) =>
        presentationOrder(5, s).join(","),
      ),
    );
    expect(seen.size).toBeGreaterThan(1);
  });

  it("one item is left alone", () => {
    expect(presentationOrder(1, "x")).toEqual([0]);
  });
});

describe("policies as a requirement", () => {
  const plain = {
    hasQuiz: false,
    needsHomework: false,
    needsSignOff: false,
    isLive: false,
    hasRecording: false,
  };
  const done = {
    homeworkSubmitted: false,
    signedOff: false,
    attended: false,
    watchedRecording: false,
  };

  it("names each policy still to acknowledge", () => {
    expect(
      missingRequirements(
        { ...plain, hasPolicies: true },
        { ...done, pendingPolicies: ["Safeguarding", "Data"] },
      ),
    ).toEqual([
      "acknowledge the Safeguarding policy",
      "acknowledge the Data policy",
    ]);
  });

  it("nothing is missing once they are all acknowledged", () => {
    expect(
      missingRequirements(
        { ...plain, hasPolicies: true },
        { ...done, pendingPolicies: [] },
      ),
    ).toEqual([]);
  });
});

describe("hasRequirements", () => {
  const plain = {
    hasQuiz: false,
    needsHomework: false,
    needsSignOff: false,
    isLive: false,
    hasRecording: false,
  };

  it("a plain reading session asks for nothing, so the mentor marks it done", () => {
    expect(hasRequirements(plain)).toBe(false);
  });

  it.each([
    ["a check", { hasQuiz: true }],
    ["homework", { needsHomework: true }],
    ["a sign-off", { needsSignOff: true }],
    ["a live session", { isLive: true }],
    ["policies", { hasPolicies: true }],
  ])("%s counts as something to do", (_name, extra) => {
    expect(hasRequirements({ ...plain, ...extra })).toBe(true);
  });
});

describe("chainBuilt", () => {
  it("needs three tasks joined by at least two links", () => {
    expect(chainBuilt(0, 0)).toBe(false);
    expect(chainBuilt(3, 0)).toBe(false);
    expect(chainBuilt(3, 1)).toBe(false);
    expect(chainBuilt(2, 2)).toBe(false);
    expect(chainBuilt(3, 2)).toBe(true);
    expect(chainBuilt(10, 9)).toBe(true);
  });
});

describe("readinessState", () => {
  it("done is done, whatever the date", () => {
    expect(readinessState(true, "2020-01-01", "2026-01-01")).toBe("done");
  });

  it("behind only after the due date, not on it", () => {
    expect(readinessState(false, "2026-01-01", "2026-01-01")).toBe("pending");
    expect(readinessState(false, "2026-01-01", "2026-01-02")).toBe("behind");
  });

  it("with no due date it is only ever pending", () => {
    expect(readinessState(false, null, "2030-01-01")).toBe("pending");
  });
});

describe("withinLastWeek", () => {
  it("covers today and the six days before, no more", () => {
    expect(withinLastWeek("2026-11-09", "2026-11-09")).toBe(true);
    expect(withinLastWeek("2026-11-03", "2026-11-09")).toBe(true);
    expect(withinLastWeek("2026-11-02", "2026-11-09")).toBe(false);
  });

  it("is not in the future", () => {
    expect(withinLastWeek("2026-11-10", "2026-11-09")).toBe(false);
  });
});

describe("remindersFor", () => {
  const base = {
    done: false,
    locked: false,
    required: true,
    dueDate: null,
    today: "2026-11-09",
    startsAt: null,
    now: Date.UTC(2026, 10, 9, 12, 0),
  };

  it("nothing to say about a session with no deadline", () => {
    expect(remindersFor(base)).toEqual([]);
  });

  it("due soon from two days before the due date, through the day itself", () => {
    expect(remindersFor({ ...base, dueDate: "2026-11-12" })).toEqual([]);
    expect(remindersFor({ ...base, dueDate: "2026-11-11" })).toEqual([
      "due_soon",
    ]);
    expect(remindersFor({ ...base, dueDate: "2026-11-09" })).toEqual([
      "due_soon",
    ]);
  });

  it("overdue after the due date", () => {
    expect(remindersFor({ ...base, dueDate: "2026-11-08" })).toEqual([
      "overdue",
    ]);
  });

  it("a finished session never reminds", () => {
    expect(
      remindersFor({ ...base, dueDate: "2026-11-01", done: true }),
    ).toEqual([]);
  });

  it("an optional session is never chased for its deadline", () => {
    expect(
      remindersFor({ ...base, dueDate: "2026-11-01", required: false }),
    ).toEqual([]);
  });

  it("a locked session is not due soon, but is overdue once past its date", () => {
    expect(
      remindersFor({ ...base, dueDate: "2026-11-10", locked: true }),
    ).toEqual([]);
    expect(
      remindersFor({ ...base, dueDate: "2026-11-01", locked: true }),
    ).toEqual(["overdue"]);
  });

  it("a live session reminds in the last 24 hours before it starts", () => {
    const hour = 3_600_000;
    expect(remindersFor({ ...base, startsAt: base.now + 25 * hour })).toEqual(
      [],
    );
    expect(remindersFor({ ...base, startsAt: base.now + 23 * hour })).toEqual([
      "live_soon",
    ]);
    expect(remindersFor({ ...base, startsAt: base.now - hour })).toEqual([]);
  });

  it("can ask for a deadline and a live session at once", () => {
    expect(
      remindersFor({
        ...base,
        dueDate: "2026-11-10",
        startsAt: base.now + 3_600_000,
      }),
    ).toEqual(["due_soon", "live_soon"]);
  });
});

describe("daysUntil", () => {
  it("counts whole days, forward and back, across month ends", () => {
    expect(daysUntil("2026-11-12", "2026-11-09")).toBe(3);
    expect(daysUntil("2026-11-09", "2026-11-09")).toBe(0);
    expect(daysUntil("2026-11-01", "2026-11-09")).toBe(-8);
    expect(daysUntil("2026-12-01", "2026-11-29")).toBe(2);
    expect(daysUntil("2027-01-01", "2026-12-31")).toBe(1);
  });
});
