// What is news in a conversation a page follows: only what the agent says to the person, only what came since, once.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ConversationView } from "@earendil-works/pi-roam/v1/web";
import { NewAnswers } from "../answers.ts";
import { answer, call, person, thinking, view } from "./views.ts";

/** The sentences each of `views` brings after `first`. */
function told(first: ConversationView, ...views: ConversationView[]): string[][] {
	const answers = new NewAnswers(first);
	return views.map((each) => {
		const news = answers.next(each);
		assert.notEqual(news, "stopped");
		return news === "stopped" ? [] : news.flatMap(({ sentences }) => sentences);
	});
}

describe("new answers", () => {
	it("tells an answer's sentences as they are written, and its last one once it is committed", () => {
		const before = [person(1), answer(2, 20, "Old words.")];
		assert.deepEqual(
			told(
				view(before),
				view([...before, person(3)]),
				view([...before, person(3)], answer(0, 40, "")),
				view([...before, person(3)], answer(0, 40, "Hello th")),
				view([...before, person(3)], answer(0, 40, "Hello there. How are")),
				view([...before, person(3)], answer(0, 40, "Hello there. How are you?")),
				view([...before, person(3), answer(4, 40, "Hello there. How are you?")]),
				view([...before, person(3), answer(4, 40, "Hello there. How are you?")]),
			),
			[[], [], [], ["Hello there."], [], ["How are you?"], []],
		);
	});

	it("tells nothing that was there when the following began, and an answer being written from its next sentence", () => {
		const before = [person(1), answer(2, 20, "Old. Older.")];
		assert.deepEqual(told(view(before), view(before)), [[]]);
		assert.deepEqual(
			told(
				view(before, answer(0, 40, "One. Tw")),
				view(before, answer(0, 40, "One. Two. Three. Fo")),
				view([...before, answer(5, 40, "One. Two. Three. Four.")]),
			),
			[["Three."], ["Four."]],
		);
	});

	it("tells an answer committed whole, and of several that came at once only the newest", () => {
		assert.deepEqual(told(view([]), view([answer(1, 10, "Whole. Answer.")])), [["Whole.", "Answer."]]);
		assert.deepEqual(told(view([]), view([answer(1, 10, "One."), answer(2, 20, "Two."), answer(3, 30, "Three.")])), [
			["Three."],
		]);
		assert.deepEqual(told(view([]), view([answer(1, 10, "One.")], answer(0, 20, "Two. Th"))), [["Two."]]);
	});

	it("tells what is said before a call at once, and never thinking, calls or their results", () => {
		const said = "I'll look at it.";
		assert.deepEqual(
			told(
				view([]),
				view([], answer(0, 10, thinking("Hmm. Let me think. Well"))),
				view([], answer(0, 10, thinking("Hmm."), said)),
				view([], answer(0, 10, thinking("Hmm."), said, call("write", { text: "Not. This. One" }))),
				view([answer(1, 10, thinking("Hmm."), said, call("write", {}), "And more.")]),
			),
			[[], [], [said], ["And more."]],
		);
	});

	it("goes on with the next answer after one that never got committed", () => {
		assert.deepEqual(
			told(view([]), view([], answer(0, 10, "First try. No")), view([], answer(0, 20, "Second try. Ye"))),
			[["First try."], ["Second try."]],
		);
	});

	it("says once when the agent was stopped, in the middle of an answer or of a call after it", () => {
		const answers = new NewAnswers(view([]));
		answers.next(view([], answer(0, 10, "One. Two")));
		const aborted = { ...answer(1, 10, "One. Two and"), stopReason: "aborted" };
		assert.equal(answers.next(view([aborted])), "stopped");
		assert.deepEqual(answers.next(view([aborted])), []);
		const called = [aborted, answer(2, 20, "Looking.", call("read", {}))];
		answers.next(view(called));
		assert.equal(answers.next(stoppedRun(view(called))), "stopped");
		assert.deepEqual(answers.next(stoppedRun(view(called))), []);
		assert.deepEqual(answers.next(view([...called, answer(3, 30, "Again.")])), [
			{ answer: 30, sentences: ["Again."] },
		]);
		assert.deepEqual(new NewAnswers(stoppedRun(view(called))).next(stoppedRun(view(called))), [], "stopped before");
	});
});

/** `of` after a person stopped its run between two answers. */
function stoppedRun(of: ConversationView): ConversationView {
	return { ...of, docs: { "pi.live": { runFailure: { taskId: 1, reason: "aborted" } } } };
}
