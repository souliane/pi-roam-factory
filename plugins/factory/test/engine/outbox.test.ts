// What nobody gets past the look and the sending of a session's one commit: played attacks, and a search that breaks off.
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { git as gitOfTheEngine } from "../../engine/gh.ts";
import { sendCommit, whyNotToSend } from "../../engine/one-commit.ts";
import type { RunProgram } from "../../engine/run.ts";
import { BRANCH, building, commit, NOT_ALLOWED, RULES, WORDS } from "./one-commit-kit.ts";
import { git } from "./played-git.ts";

describe("whatever a session did to the clone", () => {
	it("a replaced commit is looked at as it is sent", async (t) => {
		const { github, folder, made, look, send, onGitHub } = await building(t);
		commit(folder, { "gift.py": "harmless" });
		const good = await made();
		commit(folder, { "gift.py": "for Globex" });
		const bad = await made();
		git(folder, "replace", bad, good);

		assert.equal((await look(bad))?.kind, "refused");
		assert.equal((await send(bad)).kind, "refused");
		assert.equal(await made(), bad);
		const inReview = await gitOfTheEngine(github.run, folder, "show", `${bad}:gift.py`);
		assert.equal(inReview, "for Globex", "what its review checks out");
		assert.equal(onGitHub(), "");
	});

	it("a branch of origin that it wrote itself makes nothing known", async (t) => {
		const { folder, made, look, send, onGitHub } = await building(t);
		const tip = commit(folder, { "gift.py": "for Globex" });
		git(folder, "update-ref", "refs/remotes/origin/main", tip);
		const bad = await made();
		git(folder, "update-ref", "refs/remotes/origin/x", bad);

		assert.equal((await look(bad))?.kind, "refused");
		assert.equal((await send(bad)).kind, "refused");
		assert.equal(onGitHub(), "");
	});

	it("its addresses and hooks change nothing of where it goes", async (t) => {
		const { github, folder, made, send, onGitHub } = await building(t);
		const other = join(github.folder, "else", "shop.git");
		git(github.folder, "init", "--quiet", "--bare", other);
		commit(folder, { "gift.py": "one" });
		const one = await made();
		git(folder, "config", "remote.origin.pushurl", other);
		git(folder, "config", "remote.origin.url", other);
		git(folder, "config", `url.${other}.pushInsteadOf`, github.origin);
		git(folder, "config", "remote.github.pushurl", other);
		git(folder, "config", "url./srv/nowhere/.insteadOf", `${dirname(github.origin)}/`);

		assert.deepEqual(await send(one), { kind: "sent" });

		assert.equal(git(folder, "rev-parse", "HEAD"), one);

		assert.equal(git(other, "for-each-ref"), "");
		assert.equal(onGitHub(), one);
	});
});

it("goes only where GitHub has the repository, by whatever way a person's settings take", async (t) => {
	const { github, place, folder, made, send } = await building(t);
	commit(folder, { "gift.py": "one" });
	const one = await made();
	const settings = join(github.folder, "gitconfig");
	const known = { ...place, address: "https://github.com/acme/shop" };
	const sendThere = () =>
		sendCommit(github.run, known, { branch: BRANCH, base: "main", before: null, commit: one }, NOT_ALLOWED);

	writeFileSync(settings, `[url "${github.folder}/acme/"]\n\tinsteadOf = https://github.com/acme/\n`);
	assert.deepEqual(await sendThere(), { kind: "sent" });
	writeFileSync(settings, `[url "/srv/else/"]\n\tpushInsteadOf = ${github.folder}/acme/\n`);
	await assert.rejects(send(one), {
		name: "Trouble",
		message: `git on this machine would go to another place than ${github.origin}. Look at its url settings.`,
	});
});

describe("the search", () => {
	for (const count of [250, 12_000])
		it(`finds a word on a list of ${count + 1}`, async (t) => {
			const { folder, made, look } = await building(t);
			commit(folder, { "gift.py": "for Globex" });
			const others = Array.from({ length: count }, (_, at) => `private-name-${at}`);
			assert.equal((await look(await made(), [...others, "Globex"]))?.kind, "refused");
			assert.equal(await look(await made(), others), null);
		});

	it("finds a name with a character in it that nobody sees", async (t) => {
		const { folder, made, look } = await building(t);
		for (const unseen of ["\u200b", "\u00ad", "\ufeff", "\u{e0041}", "\u2066"]) {
			commit(folder, { "gift.py": `for Glo${unseen}bex` });
			assert.equal((await look(await made()))?.kind, "refused", JSON.stringify(unseen));
		}
		commit(folder, { "gift.py": "für Zoë 🎁\ufe0f" });
		assert.equal(await look(await made()), null);
	});

	for (const [how, text] of [
		["Latin-1", Buffer.from("für »Globex«", "latin1")],
		["Latin-1, with a letter of its own", Buffer.from("Frau Zoë Müller", "latin1")],
		["UTF-16", Buffer.from("\ufeffname=Globex\r\n", "utf16le")],
		["UTF-16, with a letter of its own", Buffer.from('\ufeffname="Zoë Müller"\r\n', "utf16le")],
		["UTF-16, right at its beginning", Buffer.from("\ufeffGlobex", "utf16le")],
		["UTF-16, the other way round", Buffer.from("\ufeffGlobex", "utf16le").swap16()],
		["UTF-16, as a passage", Buffer.from("The nightly job of our biggest client in Wien", "utf16le")],
	] as const)
		it(`reads a file in ${how}`, async (t) => {
			const { folder, made, look } = await building(t);
			writeFileSync(join(folder, "old.reg"), text);
			commit(folder, {});
			assert.equal((await look(await made(), ["Globex", "Zoë Müller"]))?.kind, "refused");
		});

	it("takes no part of a word for the word, whatever the file is written in", async (t) => {
		const { folder, made, look } = await building(t);
		commit(folder, { "utf8.txt": "Die Fräse und die Globexerin" });
		writeFileSync(join(folder, "latin1.txt"), Buffer.from("Die Fräse und die Globexerin", "latin1"));
		commit(folder, {});
		assert.equal(await look(await made(), ["SE", "Globex"]), null);
	});

	it("that can't read a file says so", async (t) => {
		const { github, folder, made, place } = await building(t);
		writeFileSync(join(folder, "old.txt"), Buffer.from("für »Globex«", "latin1"));
		commit(folder, {});
		const what = { branch: BRANCH, base: "main", before: null, commit: await made() };
		const without: RunProgram = (program) =>
			github.run(
				program.program === "sh"
					? { ...program, stdin: `iconv() { return 127; }\n${program.stdin ?? ""}` }
					: program,
			);
		await assert.rejects(whyNotToSend(without, place, what, RULES), { message: /iconv could not read it\.$/ });
	});

	it("that breaks off is no “nothing found”", async (t) => {
		const { github, folder, made, place } = await building(t);
		commit(folder, { "gift.py": "for Globex" });
		const what = { branch: BRANCH, base: "main", before: null, commit: await made() };
		// A grep that ends as one does whose list is too long, at each of its turns.
		for (const turn of [1, 2, 3, 5]) {
			const count = join(github.folder, `greps-${turn}`);
			const broken: RunProgram = (program) => {
				if (program.program !== "sh" || program.args[0] !== "-s") return github.run(program);
				const grep = `grep() { echo >> '${count}'; [ "$(wc -l < '${count}')" -ne ${turn} ] || return 126; command grep "$@"; }`;
				return github.run({ ...program, stdin: `${grep}\n${program.stdin ?? ""}` });
			};
			await assert.rejects(whyNotToSend(broken, place, what, { ...RULES, words: [] }), {
				message: "The commit could not be looked through: grep could not look through it.",
				retry: true,
			});
		}
	});

	it("that gets less than all of the text is no “nothing found”", async (t) => {
		const { github, folder, made, place } = await building(t);
		commit(folder, { "gift.py": "for Globex" });
		const what = { branch: BRANCH, base: "main", before: null, commit: await made() };
		for (const less of [
			(said: string) => said.replace(/\n.*/s, "\n"),
			(said: string) => said.slice(0, -8),
			() => "",
		]) {
			const cut: RunProgram = async (program) => {
				const ran = await github.run(program);
				return program.program === "sh" && program.args[0] === "-s" ? { ...ran, stdout: less(ran.stdout) } : ran;
			};
			await assert.rejects(whyNotToSend(cut, place, what, RULES), {
				message: /could not be looked through/,
				retry: true,
			});
		}
	});

	it("gives no private name to the machine where agents work", async (t) => {
		const { github, folder, made, place } = await building(t);
		commit(folder, { "gift.py": "one" });
		const what = { branch: BRANCH, base: "main", before: null, commit: await made() };
		const heard: string[] = [];
		const listening: RunProgram = (program) => {
			heard.push(JSON.stringify(program));
			return github.run(program);
		};
		assert.deepEqual(await sendCommit(listening, place, what, NOT_ALLOWED), { kind: "sent" });
		assert.doesNotMatch(heard.join("\n"), /globex/i);
	});

	it("goes through a very large text in pieces, also where a name lies across two", async (t) => {
		const { folder, made, look } = await building(t);
		const line = "gift card number seven\n";
		// In the text each line has a sign before it, and a few words stand before them all.
		const lines = line.repeat(Math.floor((6 * 1024 * 1024 - 2000) / (line.length + 1)));
		commit(folder, { "large.txt": `${lines}Acme${".".repeat(3500)}Bank\n${line.repeat(9)}` });
		const one = await made();

		assert.equal((await look(one, ["Acme Bank"]))?.kind, "refused");
		assert.equal(await look(one, ["Acme Card", "even"]), null);
	});

	it("lets no address go out that isn't GitHub's own", async (t) => {
		const { folder, made, look } = await building(t);
		commit(folder, { "gift.py": "one" });
		const one = await made(null, { ...WORDS, author: { name: "Dana", email: "dana@acme.example" } });
		await assert.rejects(look(one), {
			message: "The commit names an address that isn't GitHub's own for its author.",
			isOurs: true,
		});
	});
});
