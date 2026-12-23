// The instructions of the ready-made loops: what is shipped is what was written, and each keeps the promises of them all.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { moduleOf } from "../../shared/test/module-of.ts";
import { LOOP_TEMPLATES } from "../contract.ts";
import { TEMPLATES } from "../templates.generated.ts";
import { templatesModule } from "../templates.ts";

it("are in the plugin as they were written (else: npm run templates)", async () => {
	assert.deepEqual((await moduleOf(await templatesModule())).TEMPLATES, TEMPLATES);
});

for (const { template } of LOOP_TEMPLATES)
	describe(template, () => {
		const text = TEMPLATES[template] ?? "";

		it("says what it never does, when it is done and what it hands in, in at most 60 lines", () => {
			for (const part of ["**Never**", "**Done** means", "**Hand in**"]) assert.ok(text.includes(part), part);
			assert.ok(text.split("\n").length <= 60);
		});

		it("says what to tell when there is nothing", () => {
			assert.match(text, /in\s+one\s+line|nothing\s+new/);
		});

		if (template !== "press-review")
			it("asks for a repository where it has none", () => {
				assert.match(text, /If\s+the\s+folder\s+you\s+work\s+in\s+is\s+no\s+repository/);
			});
	});
