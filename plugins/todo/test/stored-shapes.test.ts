// A stored shape that changes without a new version would leave a running Pi unable to open its lists. A new version
// needs a way from the old one (`migrate`) and its own line here; the lines that are here never change.
import assert from "node:assert/strict";
import { it } from "node:test";
import { TodoKind } from "../contract.ts";
import { Items } from "../server.ts";

it("changes no stored shape without a new version", () => {
	const shapes = [Items["~owner"].Values, TodoKind.contract];
	assert.deepEqual(
		shapes.map(({ name, version, fingerprint }) => `${name} ${version} ${fingerprint}`),
		["souliane.todo.items 1 690c19361aa41faf", "souliane.todo.list 1 39a7b082b638298d"],
	);
});
