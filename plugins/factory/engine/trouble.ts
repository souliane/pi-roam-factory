/** Something a person has to read, as one plain sentence. `retry` says that waiting may be enough. */
export class Trouble extends Error {
	override readonly name = "Trouble";
	readonly retry: boolean;

	constructor(text: string, { retry = false, cause }: { readonly retry?: boolean; readonly cause?: unknown } = {}) {
		super(text, cause === undefined ? undefined : { cause });
		this.retry = retry;
	}
}

/** Whether `error` is trouble that says one of `words`. */
export function says(error: unknown, ...words: readonly string[]): error is Trouble {
	return error instanceof Trouble && words.some((each) => error.message.includes(each));
}
