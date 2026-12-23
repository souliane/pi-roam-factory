// Where the speech service is and its token, as the env file names them.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { envFile, listenUrl, parseEnv, readSpeech } from "../speech-config.ts";

it("reads the address and the token, past comments, spaces, other lines and a trailing slash", () => {
	const text = "# the service\r\nOTHER=1\r\n  VOICE_TOKEN = secret \r\nSPEECH_URL=https://speech.example//\r\n";
	assert.deepEqual(parseEnv(text), { url: "https://speech.example", token: "secret" });
});

it("takes the service's own port without an address", () => {
	assert.deepEqual(parseEnv("VOICE_TOKEN=secret"), { url: "http://127.0.0.1:8000", token: "secret" });
});

it("names no service without a token or an http address", () => {
	for (const text of [
		"",
		"SPEECH_URL=http://127.0.0.1:8455",
		"VOICE_TOKEN=",
		"VOICE_TOKEN=secret\nSPEECH_URL=ftp://speech.example",
		"VOICE_TOKEN=secret\nSPEECH_URL=speech.example",
		"VOICE_TOKEN=secret\nSPEECH_URL=http://[",
	]) {
		assert.equal(parseEnv(text), undefined, JSON.stringify(text));
	}
});

it("reads the file as it is now, and nothing without one", async () => {
	const folder = await mkdtemp(join(tmpdir(), "dictate-config-"));
	try {
		const file = join(folder, "env");
		assert.equal(await readSpeech(file), undefined);
		await writeFile(file, "VOICE_TOKEN=one");
		assert.equal((await readSpeech(file))?.token, "one");
		await writeFile(file, "VOICE_TOKEN=two");
		assert.equal((await readSpeech(file))?.token, "two");
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
});

it("looks at the file SOULIANE_DICTATE_ENV names, else the speech server's own", () => {
	const before = process.env.SOULIANE_DICTATE_ENV;
	try {
		delete process.env.SOULIANE_DICTATE_ENV;
		assert.equal(envFile(), join(homedir(), ".config", "sts-server", "env"));
		process.env.SOULIANE_DICTATE_ENV = "/elsewhere/env";
		assert.equal(envFile(), "/elsewhere/env");
	} finally {
		if (before === undefined) delete process.env.SOULIANE_DICTATE_ENV;
		else process.env.SOULIANE_DICTATE_ENV = before;
	}
});

it("listens at the service's /listen, over the matching scheme", () => {
	assert.equal(listenUrl({ url: "http://127.0.0.1:8455", token: "" }), "ws://127.0.0.1:8455/listen");
	assert.equal(listenUrl({ url: "https://speech.example/base", token: "" }), "wss://speech.example/base/listen");
});
