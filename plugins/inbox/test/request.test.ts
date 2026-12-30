// The choice question's request type, as Things reads it (`inputAt`, `answerAt`, `validateAnswer`): its answer is any
// text of 1 to 4,000 characters, a choice offered or not, where Things' own Question accepts only one of its choices;
// its input is a question and, optionally, 1 to 10 choices of 1 to 400 characters (none: an open question).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Question } from "@earendil-works/pi-roam/v1";
import { ANSWER_MAX, CHOICE_MAX, CHOICES_MAX, ChoiceQuestion, QUESTION_MAX } from "../contract.ts";
import { COPIES_MAX } from "../links.ts";

const input = { question: "Which database?", choices: ["Postgres", "SQLite"] };
const open = { question: "Which database?" };

/** Whether `run` completes: the type's own checks refuse by throwing. */
function passes(run: () => void): boolean {
	try {
		run();
		return true;
	} catch {
		return false;
	}
}

/** Whether an answer is taken for `asked`, as Things runs the type's checks before it stores an answer. */
function accepts(answer: unknown, asked: unknown = input): boolean {
	return passes(() => {
		ChoiceQuestion.answerAt(answer);
		ChoiceQuestion.validateAnswer(ChoiceQuestion.inputAt(asked), answer as never);
	});
}

describe("the answer", () => {
	it("accepts the text of a choice", () => {
		assert.ok(accepts({ text: "Postgres" }));
		assert.ok(accepts({ text: "SQLite" }));
	});

	it("accepts a text that is no choice: the free-text box", () => {
		assert.ok(accepts({ text: "Neither: use DuckDB" }));
		// Not even a case-insensitive match of a choice is a choice: the agent's call reads the text as typed.
		assert.ok(accepts({ text: "postgres" }));
	});

	it("accepts any text when there are no choices: an open question", () => {
		assert.ok(accepts({ text: "DuckDB" }, open));
	});

	it("refuses an empty text, or none", () => {
		assert.ok(!accepts({ text: "" }));
		assert.ok(!accepts({}));
		assert.ok(!accepts({ text: 3 }));
		assert.ok(!accepts({ text: "" }, open));
	});

	it("takes up to 4,000 characters and refuses more", () => {
		assert.equal(ANSWER_MAX, 4000);
		assert.ok(accepts({ text: "x".repeat(ANSWER_MAX) }));
		assert.ok(!accepts({ text: "x".repeat(ANSWER_MAX + 1) }));
	});

	it("refuses a field it doesn't know", () => {
		assert.ok(!accepts({ text: "Postgres", extra: true }));
	});
});

describe("against Things' own Question", () => {
	it("has the same answer shape but no choice check of its own", () => {
		// The shape is the same: any non-empty text of up to 4,000 characters …
		assert.ok(passes(() => Question.answerAt({ text: "Neither" })));
		assert.ok(passes(() => ChoiceQuestion.answerAt({ text: "Neither" })));
		// … but Things' Question then holds the answer to its choices, and ours to nothing.
		assert.ok(passes(() => Question.validateAnswer(input, { text: "Postgres" })));
		assert.throws(() => Question.validateAnswer(input, { text: "Neither" }), "a text that is no choice is refused");
		assert.ok(passes(() => ChoiceQuestion.validateAnswer(input, { text: "Neither" })));
		assert.ok(passes(() => ChoiceQuestion.validateAnswer(input, { text: "Postgres" })));
	});

	it("is the only one of the two to accept a free text while choices are offered", () => {
		const free = { text: "Neither: use DuckDB" };
		assert.deepEqual(
			[passes(() => Question.validateAnswer(input, free)), passes(() => ChoiceQuestion.validateAnswer(input, free))],
			[false, true],
		);
	});

	it("asks an open question as Things' does: with no choices, any text answers", () => {
		assert.ok(passes(() => Question.validateAnswer(open, { text: "DuckDB" })));
		assert.ok(passes(() => ChoiceQuestion.validateAnswer(open, { text: "DuckDB" })));
	});

	it("offers one choice, where Things' Question wants at least two", () => {
		const one = { question: "Sure?", choices: ["Yes"] };
		assert.ok(!passes(() => Question.inputAt(one)));
		assert.ok(passes(() => ChoiceQuestion.inputAt(one)));
	});
});

describe("the input", () => {
	const choices = (count: number) => Array.from({ length: count }, (_, index) => `Choice ${index + 1}`);
	const reads = (value: unknown): boolean => passes(() => ChoiceQuestion.inputAt(value));

	it("takes a question and one choice", () => {
		assert.ok(reads({ question: "Sure?", choices: ["Yes"] }));
	});

	it("takes a question with no choices: an open question", () => {
		assert.ok(reads({ question: "What should it be called?" }));
		assert.deepEqual(ChoiceQuestion.inputAt({ question: "What should it be called?" }), {
			question: "What should it be called?",
		});
	});

	it("takes up to 10 choices and refuses 11", () => {
		assert.equal(CHOICES_MAX, 10);
		assert.ok(reads({ question: "Which?", choices: choices(CHOICES_MAX) }));
		assert.ok(!reads({ question: "Which?", choices: choices(CHOICES_MAX + 1) }));
	});

	it("refuses an empty list of choices: leave them out for an open question", () => {
		assert.ok(!reads({ question: "Which?", choices: [] }));
	});

	it("refuses an empty choice, and one of over 400 characters", () => {
		assert.equal(CHOICE_MAX, 400);
		assert.ok(!reads({ question: "Which?", choices: ["A", ""] }));
		assert.ok(reads({ question: "Which?", choices: ["x".repeat(CHOICE_MAX)] }));
		assert.ok(!reads({ question: "Which?", choices: ["x".repeat(CHOICE_MAX + 1)] }));
	});

	it("refuses an empty question, and one of over 4,000 characters", () => {
		assert.ok(!reads({ question: "", choices: ["A"] }));
		assert.ok(!reads({ question: "" }));
		assert.ok(reads({ question: "x".repeat(QUESTION_MAX), choices: ["A"] }));
		assert.ok(!reads({ question: "x".repeat(QUESTION_MAX + 1), choices: ["A"] }));
	});

	it("refuses choices that are not texts", () => {
		assert.ok(!reads({ question: "Which?", choices: [1, 2] }));
		assert.ok(!reads({ question: "Which?", choices: "A" }));
	});

	it("refuses the old name of the choices", () => {
		assert.ok(!reads({ question: "Which?", options: ["A", "B"] }));
	});
});

describe("the texts to copy", () => {
	const reads = (copies: unknown): boolean => passes(() => ChoiceQuestion.inputAt({ question: "Which?", copies }));
	const texts = (count: number) => Array.from({ length: count }, (_, index) => `text-${index}`);

	it("are 1 to 20, each of 1 to 4,000 characters, or left out", () => {
		assert.equal(COPIES_MAX, 20);
		assert.ok(reads(texts(1)));
		assert.ok(reads(texts(COPIES_MAX)));
		assert.ok(reads(["x".repeat(QUESTION_MAX)]));
		assert.ok(!reads(texts(COPIES_MAX + 1)));
		assert.ok(!reads([]));
		assert.ok(!reads([""]));
		assert.ok(!reads(["x".repeat(QUESTION_MAX + 1)]));
	});
});

describe("a stored question of an older version", () => {
	it("keeps its links, and has nothing to copy", () => {
		const links = [{ label: "#12", url: "https://github.com/acme/app/pull/12" }];
		for (const stored of [open, { ...input, links }, { question: "Run `npm test`?" }])
			assert.deepEqual(ChoiceQuestion.inputAt(stored, 3), stored);
	});

	it("keeps its question and choices, and has no links", () => {
		assert.deepEqual(ChoiceQuestion.inputAt({ question: "Which?", choices: ["A"] }, 2), {
			question: "Which?",
			choices: ["A"],
		});
		assert.deepEqual(ChoiceQuestion.inputAt({ question: "Which?", options: ["A"] }, 1), {
			question: "Which?",
			choices: ["A"],
		});
	});

	it("is an open question where version 1 stored nothing to choose, and keeps its answer", () => {
		assert.deepEqual(ChoiceQuestion.inputAt({ question: "Which?", options: [] }, 1), { question: "Which?" });
		assert.deepEqual(ChoiceQuestion.answerAt({ text: "A" }, 1), { text: "A" });
	});
});

describe("the type", () => {
	it("is raised by agents only, answered by participants, and settles without a status entry", () => {
		assert.equal(ChoiceQuestion.name, "souliane.inbox.choice");
		assert.equal(ChoiceQuestion.raisedBy, "agents");
		assert.equal(ChoiceQuestion.workerRaise, true);
		assert.equal(ChoiceQuestion.notice, false);
		assert.equal(ChoiceQuestion.atLeast, "participant");
	});

	it("describes a request by its question, with or without choices", () => {
		assert.equal(ChoiceQuestion.describeInput(input), "Which database?");
		assert.equal(ChoiceQuestion.describeInput(open), "Which database?");
	});
});
