import { Trouble } from "./trouble.ts";

/** An answer of GitHub. Reading a field that is not there is an error, so missing data is never taken for "none". */
export class Answer {
	readonly value: unknown;
	readonly where: string;

	constructor(value: unknown, where = "GitHub's answer") {
		this.value = value;
		this.where = where;
	}

	/** The field `names[0]`, in it the field `names[1]`, and so on. */
	at(...names: readonly string[]): Answer {
		return names.reduce<Answer>((answer, name) => answer.#field(name), this);
	}

	get list(): readonly Answer[] {
		if (!Array.isArray(this.value)) throw this.#unexpected("a list");
		return this.value.map((entry, i) => new Answer(entry, `${this.where}[${i}]`));
	}

	get text(): string {
		if (typeof this.value !== "string") throw this.#unexpected("text");
		return this.value;
	}

	get number(): number {
		if (typeof this.value !== "number" || !Number.isInteger(this.value)) throw this.#unexpected("a whole number");
		return this.value;
	}

	get flag(): boolean {
		if (typeof this.value !== "boolean") throw this.#unexpected("true or false");
		return this.value;
	}

	get maybe(): Answer | null {
		return this.value === null ? null : this;
	}

	has(name: string): boolean {
		return fieldOf(this.value, name) !== undefined;
	}

	/** A text field that GitHub leaves out where it has nothing to say. */
	textIfThere(name: string): string | null {
		const field = fieldOf(this.value, name);
		return typeof field === "string" ? field : null;
	}

	/** What `meanings` says about this text; a text it doesn't know is an error. */
	oneOf<T>(meanings: Readonly<Record<string, T>>): T {
		const meaning = Object.hasOwn(meanings, this.text) ? meanings[this.text] : undefined;
		if (meaning !== undefined) return meaning;
		throw new Trouble(`${this.where} is “${this.text}”, which this version of the factory does not know.`);
	}

	#field(name: string): Answer {
		const field = fieldOf(this.value, name);
		if (field === undefined) throw new Trouble(`${this.where} has no “${name}”.`);
		return new Answer(field, `${this.where}.${name}`);
	}

	#unexpected(kind: string): Trouble {
		return new Trouble(`${this.where} is not what the factory expects (${kind}).`);
	}
}

/** `undefined`: it is not there. JSON has no such value of its own. */
function fieldOf(value: unknown, name: string): unknown {
	if (typeof value !== "object" || value === null || Array.isArray(value) || !Object.hasOwn(value, name))
		return undefined;
	return Reflect.get(value, name);
}
