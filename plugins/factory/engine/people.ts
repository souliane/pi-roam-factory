import type { Answer } from "./answer.ts";
import { askIfThere } from "./gh.ts";
import type { RunProgram } from "./run.ts";

const TIED = ["OWNER", "MEMBER", "COLLABORATOR"];

/** Who may write to the repository, asked once per person. */
export class People {
	readonly #run: RunProgram;
	readonly #repository: string;
	readonly #known = new Map<string, boolean>();

	constructor(run: RunProgram, repository: string) {
		this.#run = run;
		this.#repository = repository;
	}

	/** Did somebody with write access write this? Only those GitHub ties to the repository are asked about. */
	async wrote(text: Answer): Promise<boolean> {
		const account = text.at("author").maybe;
		const tied = TIED.includes(text.at("authorAssociation").text);
		if (account === null || account.at("__typename").text !== "User" || !tied) return false;

		return this.#asksOnce(account.at("login").text);
	}

	/** Was its text left by somebody with write access, or never touched since it was written? One nobody can name has none. */
	async leftAsItIs(text: Answer): Promise<boolean> {
		if (text.at("lastEditedAt").maybe === null) return true;
		const editor = text.at("editor").maybe;
		return editor !== null && editor.at("__typename").text === "User" && this.#asksOnce(editor.at("login").text);
	}

	/** The same of a text as REST tells it. */
	async wroteInRest(text: Answer): Promise<boolean> {
		const account = text.at("user").maybe;
		const tied = TIED.includes(text.at("author_association").text);
		return account !== null && account.at("type").text === "User" && tied && this.#asksOnce(account.at("login").text);
	}

	async #asksOnce(login: string): Promise<boolean> {
		const known = this.#known.get(login);
		if (known !== undefined) return known;
		const mayWrite = await this.#mayWrite(login);
		this.#known.set(login, mayWrite);
		return mayWrite;
	}

	async #mayWrite(login: string): Promise<boolean> {
		const path = `repos/${this.#repository}/collaborators/${encodeURIComponent(login)}/permission`;
		const answer = await askIfThere(this.#run, path);
		return answer !== null && ["admin", "write"].includes(answer.at("permission").text);
	}
}
