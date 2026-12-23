// Code and changes as they are stored and sent: JSON that this plugin wrote itself, with the version of its shape. What
// an older version wrote isn't read: the code is looked at anew, and the question about it asked anew.

import { isFields } from "./check-shape.ts";
import type { Code } from "./code.ts";
import type { Change } from "./code-change.ts";

/** Goes up whenever `Code` or `Change` changes its shape: `test/code.test.ts` tells. */
const SHAPE = 1;

/** Code to store. */
export function codeOut(code: Code): string {
	return JSON.stringify({ shape: SHAPE, code });
}

/** Code as it is stored; `null`: none, or of another shape. */
export function codeIn(stored: string): Code | null {
	const value = valueIn(stored, "code");
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: `codeOut` wrote it, in this shape
	return value === undefined ? null : (value as Code);
}

/** Changes to store. */
export function changesOut(changes: readonly Change[]): string[] {
	return changes.map((change) => JSON.stringify({ shape: SHAPE, change }));
}

/** Changes as they are stored, without those of another shape. */
export function changesIn(stored: readonly string[]): Change[] {
	return stored.flatMap((each) => {
		const value = valueIn(each, "change");
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: `changesOut` wrote it, in this shape
		return value === undefined ? [] : [value as Change];
	});
}

function valueIn(stored: string, field: string): unknown {
	if (stored === "") return undefined;
	const value: unknown = JSON.parse(stored);
	return isFields(value) && value.shape === SHAPE ? value[field] : undefined;
}
