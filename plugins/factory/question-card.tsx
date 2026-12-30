// The card of a question the factory asks. Its text's first paragraph is the question, drawn by the things plugin
// (`QuestionLine`); what follows, such as a stranger's words, stands below it as plain text with its line breaks and
// scrolls when it is long. Then what the change looks like, the links, a button per choice and a field for own words.

import { Button, Field, Link, Notice, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { useTakesPresses } from "../inbox/contract.web.ts";
import { ITS_CHANGE } from "./app-links.ts";
import { FactoryKind } from "./contract.ts";
import { saysSomething, TOLD_THE_AUTHOR } from "./engine/own-words.ts";
import type { FactoryAt } from "./factory-at.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { Pictures } from "./pictures.tsx";
import { asksToDoMore, type FactoryQuestion, takesNoWords, takesWordsAlone, WORDS_MAX } from "./question.ts";
import { SessionLink } from "./session-way.tsx";
import { webAddress } from "./web-address.ts";

type Props = RequestFormProps<Static<typeof FactoryQuestion.input>, Static<typeof FactoryQuestion.answer>>;

/** The question itself: the first paragraph of its text. */
export function QuestionLine({ input }: Pick<Props, "input">) {
	return <>{partsOf(input.text).question}</>;
}

function partsOf(text: string): { readonly question: string; readonly rest: string } {
	const [question = "", ...rest] = text.trim().split(/\n\s*\n/);
	return { question, rest: rest.join("\n\n") };
}

export function QuestionCard(props: Props) {
	const { workspace, input, compact, status, mine, failed, canAnswer } = props;
	const { t } = useMessages(messages);
	const { rest } = partsOf(input.text);
	return (
		<Stack align="stretch" className={look.look} data-factory-question="" gap={compact ? "small" : "medium"}>
			<Outdated {...props} />
			{rest === "" ? null : (
				// Focusable, so that a keyboard scrolls it too.
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a scroller
				<div className={styles.words} data-factory-words="" tabIndex={0}>
					{rest}
				</div>
			)}
			{input.seen === undefined || input.factory === undefined ? null : (
				<section aria-label={t("picturesTitle")}>
					<Text className={styles.title}>{t("picturesTitle")}</Text>
					<Pictures at={{ workspace, thing: input.factory }} seen={input.seen} />
				</section>
			)}
			<CardLinks input={input} />
			{status === "resolved" && mine ? (
				<Text className={styles.said}>{t("answered", [mine.choice, mine.words].filter(Boolean).join(" — "))}</Text>
			) : null}
			{failed && canAnswer ? (
				<Notice.Root live={false} semantic="negative">
					<Notice.Icon />
					<Notice.Title role="alert">{t("answerFailed")}</Notice.Title>
				</Notice.Root>
			) : null}
			<Reply {...props} />
		</Stack>
	);
}

const BOARD = ["board"] as const;

/** A card's text stays as it was asked, so what it says of a stranger's, or of a merge, may be old. */
function Outdated({ request, workspace, input: { card, factory }, status }: Props) {
	const canBeOld = (card === "outsider" || card === "merge") && status === "open";
	return canBeOld && factory !== undefined ? (
		<IfOutdated at={{ workspace, thing: factory }} card={card} request={request} />
	) : null;
}

type MayBeOld = Pick<Props, "request"> & { readonly at: FactoryAt; readonly card: "outsider" | "merge" };

function IfOutdated({ at, card, request }: MayBeOld) {
	const { t } = useMessages(messages);
	const hold = useHeld(FactoryKind.contract, at, BOARD);
	const line = hold.kind === "ready" ? hold.held.data.board.rows.find((each) => each.request === request) : undefined;
	// A card to merge stays for a person's words while its work goes on elsewhere.
	const isOld = line !== undefined && (card === "merge" ? line.state !== "asked-to-merge" : line.outdated);
	return isOld ? (
		<Notice.Root data-factory-notice="outdated" semantic="warning">
			<Notice.Icon />
			<Notice.Title>{t(card === "merge" ? "outdatedMerge" : "outdated")}</Notice.Title>
		</Notice.Root>
	) : null;
}

/** What was built, in its session with room for comments, and the question's own links. */
function CardLinks({ input }: Pick<Props, "input">) {
	const { t } = useMessages(messages);
	const own = input.links.flatMap(({ label, url }) => {
		const href = webAddress(url);
		return href === undefined ? [] : [{ label, href }];
	});
	if (own.length === 0 && input.session === undefined) return null;
	return (
		<Stack direction="row" gap="medium" wrap="wrap">
			<SessionLink onlyIfThere session={input.session} to={ITS_CHANGE}>
				{t("seeChange")}
			</SessionLink>
			{own.map(({ label, href }) => (
				<Link href={href} key={`${label} ${href}`} rel="noopener noreferrer" target="_blank">
					{label}
				</Link>
			))}
		</Stack>
	);
}

/** What the button of `choice` says: which one is merged, since every such card has the same button at the same place. */
function labelOf(choice: string, { card, choices, links }: Props["input"]): string {
	const number = card === "merge" && choice === choices[0] ? /#\d+$/.exec(links[0]?.label ?? "") : null;
	return number === null ? choice : `${choice} ${number[0]}`;
}

/**
 * A button per choice and, where there is a choice, a field for own words. A button decides, and what is in the field goes
 * along, or it can't be pressed; on a stranger's text nothing is sent without one. Nothing for who may not answer.
 */
function Reply(props: Props) {
	const { request, input, refreshing, pending, answer, draft, setDraft } = props;
	const takesPresses = useTakesPresses(request);
	const canAnswer = props.canAnswer && takesPresses;
	const [words, setWords] = useState(() => draft?.words ?? "");
	// What was sent last: a choice, or the words alone (`""`).
	const [sent, setSent] = useState<string>();
	if (!(props.canAnswer || refreshing)) return null;
	const labels = input.choices.map((choice) => labelOf(choice, input));
	const own = saysSomething(words, [...input.choices, ...labels]) ? words.trim() : "";
	const send = (choice: string) => {
		setSent(choice);
		void answer(choice === "" ? { words: own } : { choice, ...(own === "" ? {} : { words: own }) });
	};
	const sending = pending ? sent : undefined;
	const held = own === "" ? [] : input.choices.filter((choice) => takesNoWords(input, choice));
	const change = (next: string) => {
		setWords(next);
		setDraft({ words: next });
	};
	return (
		<Stack align="stretch" gap="medium">
			<Choices canAnswer={canAnswer} held={held} input={input} onPress={send} sending={sending} />
			{input.choices.length === 1 || asksToDoMore(input.choices) ? null : (
				<OwnWords
					canAnswer={canAnswer}
					held={held}
					input={input}
					isEnough={own !== "" && takesWordsAlone(input)}
					onChange={change}
					onSend={() => send("")}
					sending={sending}
					words={words}
				/>
			)}
		</Stack>
	);
}

type Sending = Pick<Props, "canAnswer"> & {
	/** What is on its way, as it was sent; `undefined`: nothing. */
	readonly sending: string | undefined;
	/** The choices that can't be pressed, since nobody would read the words in the field. */
	readonly held: readonly string[];
};

/** The first choice is the likely answer. */
function Choices({
	input,
	canAnswer,
	sending,
	held,
	onPress,
}: Sending & Pick<Props, "input"> & { readonly onPress: (choice: string) => void }) {
	return (
		<Stack className={styles.choices} direction="row" gap="small" wrap="wrap">
			{input.choices.map((choice, index) => (
				<Button
					disabled={!canAnswer || held.includes(choice) || (sending !== undefined && sending !== choice)}
					hierarchy={index === 0 ? "primary" : "secondary"}
					key={choice}
					onClick={() => onPress(choice)}
					pending={sending === choice}
				>
					{labelOf(choice, input)}
				</Button>
			))}
		</Stack>
	);
}

type OwnProps = Sending & {
	readonly input: Props["input"];
	readonly words: string;
	/** They say more than a nod or a button, and this card takes them without one, so they can be sent alone. */
	readonly isEnough: boolean;
	readonly onChange: (words: string) => void;
	readonly onSend: () => void;
};

/** What words do on a card without a button (`does`), and why they aren't sent so (`refusal`). */
function wordsAlone(input: Props["input"]) {
	const { card, choices } = input;
	if (card === "outsider") return { does: "ownAlong", refusal: "pressYesOrNo" } as const;
	if (card === "merge") return { does: "ownChanges", refusal: "sayOrMerge" } as const;
	if (!takesWordsAlone(input)) return { does: "ownWithButton", refusal: "pressAButton" } as const;
	const refusal = "sayMore";
	if (choices.includes(TOLD_THE_AUTHOR)) return { does: "ownReviews", refusal } as const;
	return { does: "ownStarts", refusal } as const;
}

/** Below the field stands what words do that are sent without a button. */
function OwnWords({ input, words, isEnough, canAnswer, sending, held, onChange, onSend }: OwnProps) {
	const { t } = useMessages(messages);
	const [refused, setRefused] = useState(false);
	const { does, refusal } = wordsAlone(input);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (!canAnswer) return;
				if (isEnough) onSend();
				else setRefused(true);
			}}
		>
			<Stack align="stretch" gap="small">
				<Field.Root>
					<Field.Label>{t("answerOwn")}</Field.Label>
					<TextArea
						disabled={sending !== undefined}
						maxLength={WORDS_MAX}
						onValueChange={(next: string) => {
							setRefused(false);
							onChange(next);
						}}
						rows={2}
						value={words}
					/>
					<Field.Description>{t(does)}</Field.Description>
					{held.length === 0 ? null : (
						<Text role="status">
							{t("wordsUnread", held.map((choice) => `“${labelOf(choice, input)}”`).join(" and "))}
						</Text>
					)}
				</Field.Root>
				{refused ? (
					<Notice.Root live={false} semantic="warning">
						<Notice.Icon />
						<Notice.Title role="alert">{t(refusal)}</Notice.Title>
					</Notice.Root>
				) : null}
				<Stack className={styles.choices} direction="row">
					<Button
						disabled={!canAnswer || words.trim() === "" || sending !== undefined}
						hierarchy="secondary"
						pending={sending === ""}
						type="submit"
					>
						{t("answerSend")}
					</Button>
				</Stack>
			</Stack>
		</form>
	);
}
