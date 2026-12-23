// A page test that is wrong ends soon and says why. Every page test loads this, by its kit or itself.
//
// Pi Roam gives the waits of Testing Library no deadline and leaves their end to `--test-timeout`, which a file run by
// itself has not. And node:assert writes an element that isn't what was expected into its message whole, React's own
// objects behind it: more than 3 GB, in one go, so no time limit ends it.

import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { configure } from "@testing-library/dom";

/** Longer than any wait that comes true, also on a machine with much to do. */
export const GIVES_UP_MS = 20_000;

configure({ asyncUtilTimeout: GIVES_UP_MS });

type Compare = (...args: [actual: unknown, expected: unknown, message?: string | Error]) => void;

/** `compare` for all but elements: those are named in a few words where they differ. */
function inFewWords(compare: Compare, isSame: (actual: unknown, expected: unknown) => boolean): Compare {
	return (...args) => {
		const [actual, expected, message] = args;
		if (!(hasElement(actual) || hasElement(expected))) return compare(...args);
		if (isSame(actual, expected)) return undefined;
		if (message instanceof Error) throw message;
		throw new assert.AssertionError({
			message: message ?? `It is ${named(actual)}, not ${named(expected)}.`,
			actual: named(actual),
			expected: named(expected),
		});
	};
}

const equal = inFewWords(assert.equal, Object.is);
const deepEqual = inFewWords(assert.deepEqual, isDeepStrictEqual);
Object.assign(assert, { equal, strictEqual: equal, deepEqual, deepStrictEqual: deepEqual });

function hasElement(value: unknown): boolean {
	return isElement(value) || (Array.isArray(value) && value.some(isElement));
}

function isElement(value: unknown): value is Element {
	return typeof Element === "function" && value instanceof Element;
}

function named(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(named).join(", ")}]`;
	if (!isElement(value)) return String(value);
	const words = (value.textContent ?? "").replaceAll(/\s+/g, " ").trim();
	return `<${value.localName}> “${words.length > 60 ? `${words.slice(0, 60)}…` : words}”`;
}
