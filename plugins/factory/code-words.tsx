// A change of a factory in words: what it is about, and its two values.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { shippedText } from "./code.ts";
import type { Change } from "./code-change.ts";
import { messages } from "./messages.ts";
import { loopName } from "./names.ts";
import type { OwnLoop } from "./own-loops.ts";
import { lengthInWords } from "./when.ts";
import { WhenWords } from "./when-words.tsx";

/** A change in words; `texts`: the change is of a text, shown by its lines. */
export type Words = {
	readonly what: string;
	readonly from?: ReactNode;
	readonly to?: ReactNode;
	readonly texts?: { readonly from: string; readonly to: string };
};

const NAMES = {
	model: "model",
	agents: "agents",
	tries: "tries",
	merge: "merging",
	label: "label",
	keepDays: "keepDays",
	privateWords: "privateWords",
	on: "runsItself",
	everyMinutes: "howOften",
	when: "ownWhen",
	text: "instruction",
} as const;

type Of<Kind extends Change["kind"]> = Extract<Change, { readonly kind: Kind }>;

/** The words of a change, for the reader. */
export function useChangeWords(): (change: Change) => Words {
	const { t } = useMessages(messages);
	const value = useValueWords();
	const nameOf = (loop: string) => {
		const name = loopName(loop);
		return name === undefined ? loop : t(name);
	};
	return (change) => {
		switch (change.kind) {
			case "setting":
				return { what: t(NAMES[change.name]), ...value.setting(change) };
			case "loop":
				return { what: t("partOf", nameOf(change.loop), t(NAMES[change.field])), ...value.loop(change) };
			case "own":
				return { what: t("partOf", change.name, t(NAMES[change.field])), ...value.own(change) };
			case "new-own":
				return { what: t("fileNewLoop", change.made.name), ...value.made(change) };
			case "new-repository":
				return { what: t("fileNewRepository", change.repository) };
			case "gone-own":
				return { what: t("fileGoneLoop", change.name) };
			case "gone-repository":
				return { what: t("fileGoneRepository", change.repository) };
		}
	};
}

/** The words of a change's values, by its kind. */
function useValueWords() {
	const { t, locale } = useMessages(messages);
	const onOff = (on: boolean) => t(on ? "on" : "off");
	const every = (minutes: number) => t("every", lengthInWords(minutes, locale));
	const days = (count: number) => (count === 0 ? t("keepDaysNone") : lengthInWords(count * 24 * 60, locale));
	const list = (words: readonly string[]) =>
		words.length === 0 ? t("wordsNone") : new Intl.ListFormat(locale).format(words);
	const model = (choice: OwnLoop["model"]) =>
		choice === null ? t("modelNone") : t("modelWith", choice.model, choice.thinking);
	return {
		setting: (change: Of<"setting">) => {
			switch (change.name) {
				case "model":
					return both(change, model);
				case "merge":
					return both(change, (rule) => t(rule === "ask" ? "mergeAsk" : "mergeItself"));
				case "keepDays":
					return both(change, days);
				case "privateWords":
					return both(change, list);
				default:
					return both<string | number>(change, String);
			}
		},
		loop: (change: Of<"loop">) => {
			if (change.field === "on") return both(change, onOff);
			if (change.field === "everyMinutes") return both(change, every);
			const { from, to, loop } = change;
			return { texts: { from: from ?? shippedText(loop), to: to ?? shippedText(loop) } };
		},
		own: (change: Of<"own">) => {
			if (change.field === "on") return both(change, onOff);
			if (change.field === "model") return both(change, model);
			return change.field === "text" ? { texts: change } : both(change, (when) => <WhenWords when={when} />);
		},
		made: ({ made }: Of<"new-own">) => ({
			to: (
				<>
					<WhenWords when={made.when} />, {onOff(made.on === true)}
				</>
			),
			texts: { from: "", to: made.text },
		}),
	};
}

function both<T>({ from, to }: { readonly from: T; readonly to: T }, words: (value: T) => ReactNode) {
	return { from: words(from), to: words(to) };
}
