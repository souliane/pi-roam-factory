// A stored shape that changes without a new version would leave a running factory unable to open its own store.
import assert from "node:assert/strict";
import { it } from "node:test";
import { changed, recorded, shapes } from "./stored-shapes.ts";

it("changes no stored shape without a new version", () => {
	assert.deepEqual(changed(recorded(), shapes()), [], "give it a new version, with a way from the old one");
});

it("has every stored shape on record (else: npm run shapes)", () => {
	const known = recorded();
	assert.deepEqual(
		Object.keys(shapes()).filter((key) => !(key in known)),
		[],
	);
});

it("raises the version of no job", () => {
	// Pi Roam holds a job back for good that was under way when it stopped, if the plugin brings another version of it at
	// the start: whatever `accepts` says, and with it each new one of the same key. What a job has to say in addition, it
	// writes into a table itself.
	const raised = Object.keys(shapes()).filter((key) => {
		const [sort, name, version] = key.split(" ");
		return sort === "job" && version !== (name?.endsWith(".tick") || name?.endsWith(".check") ? "2" : "1");
	});
	assert.deepEqual(raised, []);
});
