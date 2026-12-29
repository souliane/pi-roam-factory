/** What every call says while GitHub knows nobody on the machine. It holds for all of a factory's work, whatever asked. */
export const NOBODY_SIGNED_IN = "Nobody is signed in to GitHub on this machine. Run “gh auth login” there.";

/** What every call says while GitHub refuses since it was asked too much. All of every factory holds back then. */
export const ASKS_FOR_A_PAUSE = "GitHub asks for a pause (rate limit). Factory tries again by itself.";

/** Something a person has to read, as one plain sentence. `retry` says that waiting may be enough. */
export class Trouble extends Error {
	override readonly name = "Trouble";
	readonly retry: boolean;
	/** Whether our own look at a text found something that must not get onto GitHub; else GitHub or git said no. */
	readonly isOurs: boolean;

	constructor(
		text: string,
		{
			retry = false,
			isOurs = false,
			cause,
		}: { readonly retry?: boolean; readonly isOurs?: boolean; readonly cause?: unknown } = {},
	) {
		super(text, cause === undefined ? undefined : { cause });
		this.retry = retry;
		this.isOurs = isOurs;
	}
}

/** Whether `error` is trouble that says one of `words`. */
export function says(error: unknown, ...words: readonly string[]): error is Trouble {
	return error instanceof Trouble && words.some((each) => error.message.includes(each));
}
