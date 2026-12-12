import { describe, expect, it } from "vitest";
import {
  QUIZ_SINK_SECONDS,
  answer,
  back,
  quizOption,
  quizOptions,
  sanitizeQuiz,
  shortlist,
  shuffled,
  startQuiz,
  tally,
  perScreen,
  startSideBySide,
  onScreen,
  mark,
  nextScreen,
} from "./sunsetQuiz";

describe("the sunset quiz", () => {
  it("offers each size with each way of sinking, over five minutes", () => {
    const all = quizOptions();
    expect(all).toHaveLength(20);
    expect(new Set(all).size).toBe(20);
    const huge = quizOption("huge-plunge");
    expect(huge?.size.size.maghrib).toBe(3);
    expect(huge?.sink).toEqual({ seconds: QUIZ_SINK_SECONDS, ease: "plunge" });
    expect(quizOption("rising-setting-linger")?.size.id).toBe("rising-setting");
    expect(quizOption("horizon-smooth")).toBeNull();
    expect(quizOption("huge-wobble")).toBeNull();
    expect(quizOptions(["huge"], ["steady", "linger"])).toEqual(["huge-steady", "huge-linger"]);
  });

  it("shuffles the same way for the same seed, keeping every option", () => {
    const all = quizOptions();
    expect(shuffled(all, 7)).toEqual(shuffled(all, 7));
    expect(shuffled(all, 7)).not.toEqual(all);
    expect([...shuffled(all, 7)].sort()).toEqual([...all].sort());
  });

  it("collects the yeses, in the order shown, and quizzes them again", () => {
    let quiz = startQuiz(["normal-smooth", "huge-plunge", "large-steady"], 1, 3);
    expect(quiz.phase).toBe("playing");
    if (quiz.phase === "setup") throw new Error("not started");
    const order = [...quiz.queue];
    quiz = answer(quiz, true);
    quiz = answer(quiz, false);
    quiz = back(quiz);
    quiz = answer(quiz, true);
    expect(quiz.phase).toBe("playing");
    quiz = answer(quiz, false);
    expect(quiz.phase).toBe("results");
    expect(shortlist(quiz)).toEqual([order[0], order[1]]);
    expect(answer(quiz, true)).toBe(quiz);

    const again = startQuiz(shortlist(quiz), 2, 9);
    expect(again.phase === "playing" && again.round).toBe(2);
    expect(again.phase === "playing" && [...again.queue].sort()).toEqual([order[0], order[1]].sort());
    expect(startQuiz([], 1, 1)).toEqual({ phase: "setup" });
  });

  it("counts the yeses for each size and each way of sinking", () => {
    let quiz = startQuiz(["huge-plunge", "huge-steady", "normal-plunge"], 1, 1);
    if (quiz.phase === "setup") throw new Error("not started");
    for (const id of [...quiz.queue]) quiz = answer(quiz, id !== "normal-plunge");
    const { sizes, eases } = tally(quiz);
    expect(sizes).toEqual([
      { id: "normal", yes: 0, of: 1 },
      { id: "huge", yes: 2, of: 2 },
    ]);
    expect(eases).toEqual([
      { id: "steady", yes: 1, of: 1 },
      { id: "plunge", yes: 1, of: 2 },
    ]);
  });

  it("starts afresh from a broken stored quiz, and carries on from a good one", () => {
    expect(sanitizeQuiz(null)).toEqual({ phase: "setup" });
    expect(sanitizeQuiz({ phase: "playing", queue: ["nope"], index: 0, answers: {} })).toEqual({
      phase: "setup",
    });
    const quiz = answer(startQuiz(["huge-plunge", "large-steady"], 1, 1), true);
    expect(sanitizeQuiz(JSON.parse(JSON.stringify(quiz)))).toEqual(quiz);
    expect(sanitizeQuiz({ ...quiz, index: 2 }).phase).toBe("results");
  });
});

describe("side by side", () => {
  it("shares the options out over as few screens of at most eight as it can", () => {
    expect(perScreen(20)).toBe(7);
    expect(perScreen(8)).toBe(8);
    expect(perScreen(9)).toBe(5);
    expect(perScreen(3)).toBe(3);
  });

  it("keeps the marked ones, a screen at a time, the rest a no", () => {
    let quiz = startSideBySide(quizOptions(), 1, 5);
    if (quiz.phase === "setup") throw new Error("not started");
    expect(onScreen(quiz)).toHaveLength(7);
    const [a, b] = onScreen(quiz);
    quiz = mark(quiz, a, true);
    quiz = mark(quiz, b, true);
    quiz = mark(quiz, b, false);
    quiz = nextScreen(quiz);
    expect(quiz.phase === "playing" && quiz.index).toBe(7);
    expect(mark(quiz, a, false)).toBe(quiz);
    quiz = back(quiz);
    expect(onScreen(quiz)[0]).toBe(a);
    quiz = nextScreen(nextScreen(nextScreen(quiz)));
    expect(quiz.phase).toBe("results");
    expect(shortlist(quiz)).toEqual([a]);
    expect(tally(quiz).sizes.reduce((n, r) => n + r.of, 0)).toBe(20);
    expect(sanitizeQuiz(JSON.parse(JSON.stringify(quiz)))).toEqual(quiz);
  });

  it("goes back from the results to the short last screen whole", () => {
    let quiz = startSideBySide(quizOptions(), 1, 5);
    if (quiz.phase === "setup") throw new Error("not started");
    const last = quiz.queue.slice(14);
    quiz = nextScreen(nextScreen(nextScreen(quiz)));
    expect(quiz.phase).toBe("results");
    quiz = back(quiz);
    expect(onScreen(quiz)).toEqual(last);
    quiz = back(quiz);
    expect(quiz.phase === "playing" && quiz.index).toBe(7);
  });
});
