// What the agents' user may do on its machine, from what the probe says; and that the probe runs on a real one.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addressOf, agentsUserWarning, warningIn } from "../../engine/agents-user.ts";
import { NOT_STARTED } from "../../engine/run.ts";
import { PlayedGitHub } from "./played-github.ts";

const PI = { uid: "1000", machine: "abc", isHere: false };
const ADVICE = "A user of its own for the factory closes this: scripts/make-user.sh in its repository.";
const AS_YOU = "The agents work as you on this machine: they can read and change all that you can, Pi's own data too.";

describe("the agents' user", () => {
	it("of its own, shut in, brings no warning", () => {
		assert.equal(warningIn("uid 1004\nmachine abc\n", { pi: PI, services: 0 }), null);
	});

	it("brings one, with a line for each thing it may do", () => {
		const said = "uid 1000\nmachine abc\nroot sudo\nroot docker\nroot docker\nnumbers\nhome /home/kim\nhome /root\n";
		assert.deepEqual(warningIn(said, { pi: PI, services: 2 }), {
			text: AS_YOU,
			details: [
				"They may do things as root without a password (sudo, docker).",
				"They can look into other people's folders (/home/kim, /root).",
				"They can reach 2 other services of this machine.",
				"Their user has more user numbers (/etc/subuid), under which a program goes round a firewall for that user.",
				ADVICE,
			],
		});
		assert.deepEqual(warningIn("uid 1004\nmachine abc\n", { pi: PI, services: 1 }), {
			text: "The agents can do more on this machine than their work needs.",
			details: ["They can reach 1 other service of this machine.", ADVICE],
		});
	});

	it("is Pi's own by the machine's number, or where Pi knows the machine as its own", () => {
		const found = (said: string, pi: typeof PI | null) => warningIn(said, { pi, services: 0 })?.text ?? null;
		assert.equal(found("uid 1000\nmachine other\n", PI), null);
		assert.equal(found("uid 1000\nmachine \n", { ...PI, machine: "" }), null);
		assert.equal(found("uid 1000\nmachine abc\n", null), null);
		assert.equal(found("uid 1000\nmachine \n", { ...PI, machine: "", isHere: true }), AS_YOU);
	});

	it("is tried at every address somebody listens on", () => {
		assert.equal(addressOf("0100007F:1538"), "127.0.0.1 5432");
		assert.equal(addressOf("00000000:0016"), "127.0.0.1 22");
		assert.equal(addressOf("0A0A5064:1F90"), "100.80.10.10 8080");
		assert.equal(addressOf(`${"0".repeat(32)}:0016`), "127.0.0.1 22");
		assert.equal(addressOf("0000000000000000FFFF00000100007F:0016"), "127.0.0.1 22");
		assert.equal(addressOf("00000000000000000000000001000000:0016"), "0000:0000:0000:0000:0000:0000:0000:0001 22");
	});

	it("that is root says so once", () => {
		assert.deepEqual(warningIn("uid 0\nmachine abc\nroot sudo\n", { pi: null, services: 0 }), {
			text: "The agents work as root on this machine.",
			details: [ADVICE],
		});
	});

	it("is tried on a real machine", async (t) => {
		const github = new PlayedGitHub();
		t.after(() => github.remove());
		const found = await agentsUserWarning(github.run, null);
		for (const line of found?.details.slice(0, -1) ?? []) assert.match(line, /^They|^Their/);
	});

	it("that can't be tried is an error, not all right", async () => {
		const run = async () => ({ code: NOT_STARTED, stdout: "", stderr: "" });
		await assert.rejects(agentsUserWarning(run, null), { retry: true });
	});
});
