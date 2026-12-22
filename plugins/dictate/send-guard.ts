// Holds a send back while dictation is being written. Pi Roam has no hook before a send, so this works on the marks the
// composer puts in its page (`data-…`), and only on the one composer the button is in: a send by its keys, by Send or
// from Send's menu first stops the dictation and waits for the last words, then happens once, as it was asked. When
// nothing is being dictated, nothing is touched; where the marks are not found, sends behave as without dictation.

export type SendKeys = Readonly<Record<"send" | "queue" | "other", (event: KeyboardEvent) => boolean>>;

/**
 * A send went on to the composer (`sent`), or was held back and its text stays: the last words didn't arrive
 * (`incomplete`), or they are written but the send couldn't be made again (`unsent`).
 */
export type SendOutcome = "sent" | "incomplete" | "unsent";

export type SendGuard = {
	/** Whether words are still to come: dictation listens, or writes its last. */
	readonly dictating: () => boolean;
	/** Stops dictating; answers once nothing more is written: whether all that was said is. */
	readonly finish: () => Promise<boolean>;
	/** The person's keys for the composer's sends. */
	readonly keys: () => SendKeys;
	/** A touch screen: the Send key adds a line there. */
	readonly touch: () => boolean;
	/** What became of a send. */
	readonly report: (outcome: SendOutcome) => void;
};

const PROMPT = "[data-message]";
const SEND = "[data-composer-send]";
const MENU_ITEM = "[data-composer-send-as], [data-composer-send-to]";

/** Long enough for the page to draw the last words: Send is disabled while the field is empty. */
const DRAW_MS = 50;

/** Guards `composer`'s sends until the returned call, which also drops a send that waits. */
export function guardSends(composer: HTMLElement, guard: SendGuard): () => void {
	const sends = new Sends(composer, guard);
	return () => sends.end();
}

/** How a send that was held back is made again; answers whether it could be. */
type Resend = () => boolean;

class Sends {
	readonly #composer: HTMLElement;
	readonly #guard: SendGuard;
	readonly #listening = new AbortController();
	/** A send waits for the words. */
	#held = false;
	/** The held send is going on to the composer now. */
	#replaying = false;
	/** The pointer pressing a disabled Send. */
	#pressed: number | undefined;

	constructor(composer: HTMLElement, guard: SendGuard) {
		this.#composer = composer;
		this.#guard = guard;
		const options = { capture: true, signal: this.#listening.signal };
		composer.addEventListener("keydown", (event) => this.#key(event), options);
		composer.addEventListener("click", (event) => this.#click(event), options);
		composer.addEventListener("pointerdown", (event) => this.#down(event), options);
		composer.addEventListener("pointerup", (event) => this.#up(event), options);
		composer.addEventListener("pointercancel", () => this.#letGo(), options);
		// Send's menu is drawn outside the composer.
		composer.ownerDocument.addEventListener("click", (event) => this.#pick(event), options);
	}

	end(): void {
		this.#listening.abort();
	}

	get #holding(): boolean {
		return !this.#replaying && (this.#held || this.#guard.dictating());
	}

	get #field(): HTMLElement | null {
		return this.#composer.querySelector<HTMLElement>(PROMPT);
	}

	get #button(): HTMLButtonElement | null {
		return this.#composer.querySelector<HTMLButtonElement>(SEND);
	}

	/** Whether Send's menu is open: the composer marks its trigger. */
	get #menuOpen(): boolean {
		return (this.#button?.closest("[data-popup-open]") ?? null) !== null;
	}

	/** Takes `event` from the composer; the first of these sends happens (`send`) once the words are in. */
	#hold(event: Event, send: Resend): void {
		event.preventDefault();
		event.stopPropagation();
		if (this.#held) return;
		this.#held = true;
		void this.#afterwards(send);
	}

	async #afterwards(send: Resend): Promise<void> {
		const complete = await this.#guard.finish();
		if (complete) await new Promise((resolve) => setTimeout(resolve, DRAW_MS));
		this.#held = false;
		if (this.#listening.signal.aborted) return;
		if (!complete) {
			this.#guard.report("incomplete");
			return;
		}
		this.#replaying = true;
		try {
			// An empty field has nothing to send: no failure.
			const sent = send() || (this.#field?.textContent ?? "").trim() === "";
			this.#guard.report(sent ? "sent" : "unsent");
		} finally {
			this.#replaying = false;
		}
	}

	readonly #tapSend: Resend = () => {
		const send = this.#button;
		if (send === null || send.disabled) return false;
		send.click();
		return true;
	};

	#press(init: KeyboardEventInit): Resend {
		return () => {
			const field = this.#field;
			field?.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true, cancelable: true }));
			return field !== null;
		};
	}

	#key(event: KeyboardEvent): void {
		if (this.#replaying || !isTyped(event) || !this.#isSend(event)) return;
		if (!this.#holding) {
			// With nothing written there is no Send to press, and the key sends nothing.
			if (this.#button?.disabled === false) this.#guard.report("sent");
			return;
		}
		const { key, code, altKey, ctrlKey, metaKey, shiftKey } = event;
		this.#hold(event, this.#press({ key, code, altKey, ctrlKey, metaKey, shiftKey }));
	}

	/** Whether a key sends: Queue anywhere, Send but on a touch screen, and Send other in a chat. */
	#isSend(event: KeyboardEvent): boolean {
		const keys = this.#guard.keys();
		if (keys.queue(event) || (!this.#guard.touch() && keys.send(event))) return true;
		return this.#composer.querySelector("[data-composer-chat-mode]") !== null && keys.other(event);
	}

	#click(event: MouseEvent): void {
		// While the menu is open (a long press), the release of Send sends nothing: left to the composer.
		if (this.#replaying || closest(event, SEND) === null || this.#menuOpen) return;
		if (!this.#holding) {
			this.#guard.report("sent");
			return;
		}
		this.#hold(event, this.#tapSend);
	}

	// A disabled button gets no click: a tap on the greyed Send, before the first words are written, is read from its
	// pointer.
	#down(event: PointerEvent): void {
		const isTap = this.#button?.disabled === true && event.button === 0;
		this.#pressed = isTap && this.#holding && isOn(this.#button, event) ? event.pointerId : undefined;
	}

	#up(event: PointerEvent): void {
		if (event.pointerId !== this.#pressed) return;
		this.#letGo();
		if (isOn(this.#button, event) && this.#holding) this.#hold(event, this.#tapSend);
	}

	#letGo(): void {
		this.#pressed = undefined;
	}

	/** An item picked while this composer's Send holds the menu open is its own. */
	#pick(event: MouseEvent): void {
		const item = closest(event, MENU_ITEM);
		if (item === null || !this.#menuOpen) return;
		if (!this.#holding) {
			this.#guard.report("sent");
			return;
		}
		this.#hold(event, this.#picking(item));
		// The composer doesn't see the pick, so the menu is closed here (the field isn't empty while it is open,
		// so this Escape stops no run).
		item.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
	}

	/** What picking `item` of Send's menu does, to do it later: Send, or the key that means the same. */
	#picking(item: Element): Resend {
		const as = item.getAttribute("data-composer-send-as");
		if (as === "steer") return this.#tapSend;
		const keys = this.#guard.keys();
		const [matches, inits] =
			as === "followUp"
				? [keys.queue, [{ ...ENTER, altKey: true }]]
				: [
						keys.other,
						[
							{ ...ENTER, ctrlKey: true },
							{ ...ENTER, metaKey: true },
						],
					];
		const init = inits.find((each) => matches(new KeyboardEvent("keydown", each)));
		// Keys the person moved elsewhere: not sent, and said so.
		return init === undefined ? () => false : this.#press(init);
	}
}

const ENTER = { key: "Enter", code: "Enter" };

/** The nearest element around what `event` happened on that fits `selector`. */
function closest(event: Event, selector: string): Element | null {
	return event.target instanceof Element ? event.target.closest(selector) : null;
}

/** Whether a key goes to the message: an input method's are its own, and an open list at the caret takes Enter first. */
function isTyped(event: KeyboardEvent): boolean {
	const field = closest(event, PROMPT);
	return field !== null && !event.isComposing && !event.defaultPrevented && !field.hasAttribute("data-popup-open");
}

/** Whether a pointer is on `button`. */
function isOn(button: HTMLElement | null, { target, clientX: x, clientY: y }: PointerEvent): boolean {
	if (button === null) return false;
	if (target instanceof Node && button.contains(target)) return true;
	const { left, right, top, bottom, width } = button.getBoundingClientRect();
	return width > 0 && x >= left && x <= right && y >= top && y <= bottom;
}
