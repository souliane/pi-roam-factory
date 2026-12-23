// What the guard does with a send it held back when it can't be made again as it was asked: on a bare composer, since
// the real one can't be brought into these states from outside.
import "../../shared/test/red-page.ts";
import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import "@earendil-works/pi-roam/v1/testing/page";
import { fireEvent } from "@testing-library/dom";
import { guardSends, type SendOutcome } from "../send-guard.ts";

afterEach(() => document.body.replaceChildren());

/** A composer with a text, dictating; `keys`: what the person's keys are. */
function composer({ canQueue = true } = {}) {
	document.body.innerHTML = `
		<div id="composer"><p data-message contenteditable>Some words.</p><i><button data-composer-send>Send</button></i></div>
		<ul><li data-composer-send-as="followUp">Queue</li></ul>`;
	const find = <E extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<E>(selector)!;
	const words = Promise.withResolvers<boolean>();
	const did = { asked: 0, clicks: 0, keys: 0, outcomes: [] as SendOutcome[] };
	const isEnter = (event: KeyboardEvent) => event.key === "Enter";
	const end = guardSends(find("#composer"), {
		dictating: () => true,
		finish: () => {
			did.asked++;
			return words.promise;
		},
		keys: () => ({
			send: (event) => isEnter(event) && !event.altKey,
			queue: (event) => canQueue && isEnter(event) && event.altKey,
			other: () => false,
		}),
		touch: () => false,
		report: (outcome) => did.outcomes.push(outcome),
	});
	const send = find<HTMLButtonElement>("[data-composer-send]");
	send.addEventListener("click", () => did.clicks++);
	find("[data-message]").addEventListener("keydown", () => did.keys++);
	/** The last words are in; then a moment for what the guard does. */
	const written = async () => {
		words.resolve(true);
		await new Promise((resolve) => setTimeout(resolve, 100));
	};
	return { did, end, send, field: find("[data-message]"), item: find("li"), written };
}

it("sends nothing once the composer is gone, whatever still comes in", async () => {
	const { did, end, send, written } = composer();
	fireEvent.click(send);
	end();
	await written();
	assert.deepEqual(did, { asked: 1, clicks: 0, keys: 0, outcomes: [] });
});

it("says that it isn't sent when Send can't be pressed any more", async () => {
	const { did, send, written } = composer();
	fireEvent.click(send);
	send.disabled = true;
	await written();
	assert.deepEqual(did, { asked: 1, clicks: 0, keys: 0, outcomes: ["unsent"] });
});

it("says that it isn't sent, instead of sending it at once, when the person's keys can't queue", async () => {
	const { did, send, item, written } = composer({ canQueue: false });
	send.parentElement!.setAttribute("data-popup-open", "");
	fireEvent.click(item);
	await written();
	assert.deepEqual(did, { asked: 1, clicks: 0, keys: 0, outcomes: ["unsent"] });
});

it("takes a finger that slides off the greyed Send for no send", async () => {
	const { did, send, field, written } = composer();
	send.disabled = true;
	fireEvent.pointerDown(send, { button: 0, pointerId: 1 });
	fireEvent.pointerUp(field, { button: 0, pointerId: 1 });
	await written();
	assert.deepEqual(did, { asked: 0, clicks: 0, keys: 0, outcomes: [] });
});

it("leaves Enter to a list that is open at the caret", async () => {
	const { did, field, written } = composer();
	field.setAttribute("data-popup-open", "");
	fireEvent.keyDown(field, { key: "Enter" });
	await written();
	assert.deepEqual(did, { asked: 0, clicks: 0, keys: 1, outcomes: [] });
});
