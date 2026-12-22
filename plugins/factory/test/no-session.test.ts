// Why no session could be made, in words for a person: no ids, and where to put it right.
import { it } from "node:test";
import { whyNoSession } from "../no-session.ts";

it("says what is wrong without ids", (t) => {
	const id = "01a29ab4-1f1f-76e9-bcd2-873078164acf";
	t.assert.snapshot(
		[
			`sessions: model claude-x of ${id} is not offered in ${id}`,
			`environments: machine ${id} is not available to the caller here (noUse)`,
			"The person the factory works for here is gone: choose the machine again in the settings.",
		].map((text) => whyNoSession(new Error(text))),
	);
});
