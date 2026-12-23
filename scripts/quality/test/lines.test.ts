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

it("holds the whole of a version to its number, which follows it down and goes up with a reason", () => {
	const why = "feat: 2\n\nGrows: carts can be shared by a family";
	assert.equal(wholeFault({ lines: 990, most: 1000, mostBefore: 1000 }, ""), null);
	assert.match(wholeFault({ lines: 1001, most: 1000, mostBefore: 1000 }, why) ?? "", /1001 lines, and .* allows 1000/);
	assert.match(
		wholeFault({ lines: 600, most: 1000, mostBefore: 1000 }, why) ?? "",
		/write that into .* instead of 1000/,
	);
	assert.match(
		wholeFault({ lines: 1200, most: 1200, mostBefore: 1000 }, "feat: 2") ?? "",
		/goes up from 1000 to 1200/,
	);
	assert.equal(wholeFault({ lines: 1200, most: 1200, mostBefore: 1000 }, why), null);
	assert.equal(wholeFault({ lines: 1200, most: 1200, mostBefore: null }, "feat: 1"), null);
});
