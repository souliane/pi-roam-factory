// A change of a factory in words: what it is about, and its two values. The same on a page and on a card the server
// makes.

import { whenText } from "../loops/contract.text.ts";
import { messages as loopMessages, type Loop as OwnLoop, type When } from "../loops/contract.ts";
import { lengthInWords } from "../shared/when.ts";
import { shippedText } from "./code.ts";
import type { Change } from "./code-change.ts";
import type { TextsIn } from "./messages.ts";
import { loopName } from "./names.ts";
import { SESSION_MINUTES } from "./steps.ts";

/** A change in words; `texts`: the change is of a text, shown by its lines. */
export type Words = {
	readonly what: string;
	readonly from?: string;
	readonly to?: string;
	readonly texts?: { readonly from: string; readonly to: string };
};

type Of<Kind extends Change["kind"]> = Extract<Change, { readonly kind: Kind }>;

const NAMES = {
	model: "model",
	thinking: "thinking",
	minutes: "minutes",
	agents: "agents",
	tries: "tries",
	merge: "merging",
	check: "checkFirst",
	label: "label",
	keepDays: "keepDays",
	privateWords: "privateWords",
	chatsHandOver: "chatsHandOver",
	on: "runsItself",
	everyMinutes: "howOften",
	when: "fileWhen",
	text: "instruction",
	skills: "skills",
} as const;

const STEP_NAMES = {
	default: "stepDefault",
	check: "stepCheck",
	code: "stepCode",
	review: "stepReview",
	ship: "stepShip",
} as const;

/** Names a model provider by its id; where nobody says yes to anything it may be left out. */
export type ProviderName = (provider: string) => string;

/** The texts, and the names of the model providers: the same model from another one is another bill. */
type Reader = TextsIn & {
	readonly provider?: ProviderName;
	/** As in `whenText`: the time zone of who reads it on a page, never that of the server. */
	readonly readerZone?: string;
};

/** The names in `rows`; one that two have, or nobody knows, comes with its id. */
export function providerNames(rows: readonly { readonly provider: string; readonly name: string }[]): ProviderName {
	return (id) => {
		const name = rows.find(({ provider }) => provider === id)?.name;
		if (name === undefined) return id;
		return rows.some((other) => other.provider !== id && other.name === name) ? `${name} (${id})` : name;
	};
}

const SHORT = 7;

/** The words of `change`. */
export function changeWords(change: Change, texts: Reader): Words {
	const { t } = texts;
	switch (change.kind) {
		case "setting":
			return {
				what: t(NAMES[change.name]),
				...both<Of<"setting">["from"]>(change, (value) => settingText(change.name, value, texts)),
			};
		case "loop": {
			const name = loopName(change.loop);
			const what = t("partOf", name === undefined ? change.loop : t(name), t(NAMES[change.field]));
			return { what, ...loopValues(change, texts) };
		}
		case "step":
			return {
				what: t("partOf", t(STEP_NAMES[change.step]), t(NAMES[change.field])),
				...both<Of<"step">["from"]>(change, (value) => stepText(change, value, texts)),
			};
		case "own":
			return { what: t("partOf", change.name, t(NAMES[change.field])), ...ownValues(change, texts) };
		case "new-own":
			return {
				what: t("fileNewLoop", change.made.name),
				to: madeText(change.made, texts),
				texts: { from: "", to: change.made.text },
			};
		case "skill-set":
			return {
				what: t("skillSetOf", change.repository),
				...both<string | null>(change, (commit) => (commit === null ? t("skillSetNot") : commit.slice(0, SHORT))),
			};
		case "skill-order":
			return { what: t("skillOrder"), ...both<readonly string[]>(change, (names) => listed(names, texts)) };
		case "skill-fits":
			return {
				what: t("partOf", change.skill, t("skillFits")),
				...both<readonly string[] | null>(change, (files) =>
					files === null ? t("skillFitsShipped") : listed(files, texts),
				),
			};
		default:
			return { what: listText(change, texts) };
	}
}

function listText(change: Of<"gone-own" | "new-repository" | "gone-repository">, { t }: TextsIn): string {
	if (change.kind === "gone-own") return t("fileGoneLoop", change.name);
	const isNew = change.kind === "new-repository";
	return t(isNew ? "fileNewRepository" : "fileGoneRepository", change.repository);
}

function both<T>({ from, to }: { readonly from: T; readonly to: T }, words: (value: T) => string) {
	return { from: words(from), to: words(to) };
}

function onOff(on: boolean, { t }: TextsIn): string {
	return t(on ? "on" : "off");
}

function modelText(choice: OwnLoop["model"], texts: Reader): string {
	return choice === null ? texts.t("modelNone") : texts.t("modelWith", modelName(choice, texts), choice.thinking);
}

function modelName(
	{ provider: id, model }: Pick<NonNullable<OwnLoop["model"]>, "provider" | "model">,
	{ t, provider }: Reader,
): string {
	return provider === undefined ? model : t("modelFrom", model, provider(id));
}

/** All that a new loop brings but its text. */
function madeText({ when, on, model }: Of<"new-own">["made"], texts: Reader): string {
	const runs = texts.t("whenAndOn", timesText(when, texts), onOff(on === true, texts));
	return model === undefined || model === null ? runs : texts.t("madeWith", runs, modelText(model, texts));
}

function listed(words: readonly string[], { t, locale }: TextsIn): string {
	return words.length === 0 ? t("wordsNone") : new Intl.ListFormat(locale).format(words);
}

function settingText(name: Of<"setting">["name"], value: Of<"setting">["from"], texts: Reader): string {
	if (Array.isArray(value)) return listed(value, texts);
	if (value === null || typeof value === "object") return modelText(value, texts);
	if (typeof value === "boolean") return onOff(value, texts);
	if (name === "keepDays") return value === 0 ? texts.t("keepDaysNone") : daysText(Number(value), texts);
	if (name === "merge") return texts.t(value === "ask" ? "mergeAsk" : "mergeItself");
	return String(value);
}

function daysText(days: number, { locale }: TextsIn): string {
	return lengthInWords(days * 24 * 60, locale);
}

function stepText({ step, field }: Of<"step">, value: Of<"step">["from"], texts: Reader): string {
	const { t, locale } = texts;
	if (Array.isArray(value)) return listed(value, texts);
	if (typeof value === "object" && value !== null) return modelName(value, texts);
	if (typeof value === "string") return value;
	if (typeof value === "number") return lengthInWords(value, locale);
	return step === "default" && field === "minutes" ? lengthInWords(SESSION_MINUTES, locale) : t("stepAsAbove");
}

function loopValues(change: Of<"loop">, texts: TextsIn): Omit<Words, "what"> {
	if (change.field === "on") return both(change, (on) => onOff(on, texts));
	if (change.field === "everyMinutes")
		return both(change, (minutes) => texts.t("every", lengthInWords(minutes, texts.locale)));
	const shipped = shippedText(change.loop);
	return { texts: { from: change.from ?? shipped, to: change.to ?? shipped } };
}

function ownValues(change: Of<"own">, texts: Reader): Omit<Words, "what"> {
	if (change.field === "on") return both(change, (on) => onOff(on, texts));
	if (change.field === "model") return both(change, (model) => modelText(model, texts));
	if (change.field === "when") return both(change, (when) => timesText(when, texts));
	return { texts: change };
}

/** The words for times are the loops' own. A locale says how a reader writes a time, not which language they read. */
const LOOP_TEXTS = loopMessages.in(undefined);

function timesText(when: When, { locale, readerZone }: Reader): string {
	return whenText(when, { t: LOOP_TEXTS, locale, readerZone });
}
