// The store's beat: its routine waits for the next look at the clock, or for a change that may have made something due.

import { type Context, sleep, withCancel } from "@earendil-works/pi-roam/v1";

/** Lets a routine sleep until `beat()` or a time passed. A beat made while nobody sleeps ends the next sleep at once. */
export class Pulse {
	#wake: (() => void) | undefined;
	#pending = false;

	/** Something may be due now. */
	beat(): void {
		this.#pending = true;
		this.#wake?.();
	}

	/** Waits for a beat, at most `ms`; rejects when `context` ends. */
	async next(ms: number, context: Context): Promise<void> {
		if (!this.#pending) {
			const nap = withCancel(context);
			this.#wake = () => nap.cancel(new Error("The factory: a beat"));
			try {
				await sleep(ms, nap.context);
			} catch (error) {
				// Woken by a beat; anything else is the routine's own end.
				if (context.abortSignal?.aborted || !this.#pending) throw error;
			} finally {
				this.#wake = undefined;
			}
		}
		this.#pending = false;
	}
}
