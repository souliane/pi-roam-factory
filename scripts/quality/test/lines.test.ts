// Lines are counted, and a change that brings many says what for.
import assert from "node:assert/strict";
import { it } from "node:test";
import { changeIn, growthFault, inWords, MOST, wholeFault } from "../lines.ts";

it("counts what runs in a plugin, also in a moved file, and nothing else", () => {
	const numstat = [
		"10\t2\tplugins/shop/cart.ts",
		"5\t0\tplugins/shop/shop.module.css",
		"3\t1\t",
		"plugins/shop/test/old.ts",
		"plugins/shop/new name.tsx",
		"0\t0\t",
		"plugins/shop/a.ts",
		"plugins/shop/b.ts",
		"400\t0\tplugins/shop/test/cart.test.ts",
		"900\t0\tplugins/shop/texts.generated.ts",
		"70\t0\tplugins/shop/README.md",
		"80\t0\tscripts/quality/lines.ts",
		"-\t-\tplugins/shop/mark.png",
		"",
	].join("\0");
	const change = changeIn(numstat);
	assert.deepEqual(change, { added: 18, removed: 3 });
	assert.equal(inWords(change), "Lines of the product: +18 −3, net 15.");
	assert.deepEqual(changeIn(""), { added: 0, removed: 0 });
});

it("asks what for above the line, once what went is taken off", () => {
	assert.equal(growthFault({ added: MOST, removed: 0 }, "feat: a"), null);
	assert.equal(growthFault({ added: 900, removed: 600 }, "feat: a"), null);
	assert.match(growthFault({ added: MOST + 1, removed: 0 }, "feat: a") ?? "", /by 301 lines, more than 300/);
	assert.equal(growthFault({ added: 999, removed: 0 }, "feat: a\n\nGrows: carts can be shared by a family"), null);
	assert.match(growthFault({ added: 999, removed: 0 }, "feat: a\n\nGrows: a lot") ?? "", /more than 300/);
});

it("has the change that grows the whole past its ceiling take something out, or set a new one with a person's yes", () => {
	const why = "feat: 2\n\nGrows: carts can be shared by a family";
	const past = { added: 2, removed: 1, lines: 1001, most: 1000, mostBefore: 1000 };
	assert.match(
		wholeFault(past, why) ?? "",
		/has 1001 lines now, and .* allows 1000\. Take something out in the same change\. Only if nothing can go, hand in with what you looked at and what each would cost, .* only when a person has said so\. With their yes, write 2000 there/,
	);
	assert.match(
		wholeFault({ ...past, lines: 1701 }, why) ?? "",
		/write 3000 there/,
		"with room for small ones after it",
	);
	assert.equal(wholeFault({ ...past, lines: 1000 }, "feat: 2"), null);
	assert.equal(wholeFault({ ...past, added: 1 }, "feat: 2"), null, "it was past it before");
	const raised = { ...past, most: 2000 };
	assert.match(wholeFault(raised, "feat: 2") ?? "", /goes up from 1000 to 2000, which takes a person's yes/);
	assert.equal(wholeFault(raised, why), null);
	assert.equal(wholeFault({ ...raised, mostBefore: null }, "feat: 1"), null);
});
