// What a machine says about its room, as words or as nothing, and how long it is listened to.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, type EpochMs, epochOf } from "@earendil-works/pi-roam/v1";
import { NodeExecutionEnv } from "@earendil-works/pi-roam/v1/server";
import { type Full, fullness, fullnessIn, Patience } from "../room.ts";

const FREE = "memory 8000000\nmemory-short 0.10\ncpu-short 12.50\ndisk 90000000\n";

it("a machine is full when its memory, its disk or its processors are, and never when it says nothing", (t) => {
	t.assert.snapshot({
		room: fullnessIn(FREE) ?? null,
		"exactly at the limit": fullnessIn(FREE.replace("12.50", "60.00")) ?? null,
		processors: fullnessIn(FREE.replace("12.50", "81.00")),
		"short of memory": fullnessIn(FREE.replace("0.10", "25.10")),
		memory: fullnessIn(FREE.replace("8000000", "900000")),
		disk: fullnessIn(FREE.replace("90000000", "2100000")),
		"disk before processors": fullnessIn(FREE.replace("90000000", "2100000").replace("12.50", "81.00")),
		"a Mac, which tells its disk only": fullnessIn("disk 90000000") ?? null,
		nothing: fullnessIn("") ?? null,
	});
});

it("reads a real machine", async () => {
	const said = await fullness({ env: new NodeExecutionEnv({ cwd: "/" }) }, "/", context);
	assert.ok(said === undefined || said.text !== "");
});

it("processors hold a session up for ten minutes at most, memory and disk as long as they are full", () => {
	const minute = (count: number): EpochMs => epochOf(count * 60_000);
	const full = (of: Full["of"]) => new Map([["shop", { of, text: of }]]);
	const patience = new Patience();
	const held = (of: Full["of"], at: number) => [...patience.held(full(of), minute(at)).values()];
	assert.deepEqual(
		[held("processors", 0), held("processors", 9), held("processors", 10)],
		[["processors"], ["processors"], []],
	);
	assert.deepEqual([held("disk", 11), held("disk", 60)], [["disk"], ["disk"]]);
	assert.deepEqual(held("processors", 61), ["processors"], "its ten minutes begin again");
	assert.equal(patience.held(new Map(), minute(62)).size, 0);
	assert.deepEqual(held("processors", 72), ["processors"], "nobody waited meanwhile");
});
