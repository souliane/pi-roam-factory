// The card of a question the factory asks. Its text's first paragraph is the question, drawn by the things plugin
// (`QuestionLine`); what follows, such as a stranger's words, stands below it as plain text with its line breaks and
// scrolls when it is long. Then what the change looks like, the links, and a button per choice.

import { Button, Field, Link, Notice, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { ITS_CHANGE } from "./app-links.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { useOpenSession } from "./open-session.ts";
import styles from "./pages.module.css";
import { Pictures } from "./pictures.tsx";
import { type FactoryQuestion, takesWords } from "./question.ts";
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

export function QuestionCard({ workspace, input, compact, status, mine, failed, canAnswer, ...answering }: Props) {
	const { t } = useMessages(messages);
	const { rest } = partsOf(input.text);
	return (
		<Stack align="stretch" className={look.look} data-factory-question="" gap={compact ? "small" : "medium"}>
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
			{status === "resolved" && mine ? <Text>{t("answered", mine.choice)}</Text> : null}
			{failed && canAnswer ? (
				<Notice.Root live={false} semantic="negative">
					<Notice.Icon />
					<Notice.Title role="alert">{t("answerFailed")}</Notice.Title>
				</Notice.Root>
			) : null}
			<AnswerButtons canAnswer={canAnswer} choices={input.choices} {...answering} />
			{canAnswer && takesWords(input.card) ? <OwnWords {...answering} /> : null}
		</Stack>
	);
}

/** What was built, in its session with room for comments, and the question's own links. */
function CardLinks({ input }: Pick<Props, "input">) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const session = useOpenSession(input.session);
	const own = input.links.flatMap(({ label, url }) => {
		const href = webAddress(url);
		return href === undefined ? [] : [{ label, href }];
	});
	if (own.length === 0 && session === undefined) return null;
	return (
		<Stack direction="row" gap="medium" wrap="wrap">
			{session === undefined ? null : (
				<Link href={links.href({ kind: "workspace", workspace: session }, ITS_CHANGE)}>{t("seeChange")}</Link>
			)}
			{own.map(({ label, href }) => (
				<Link href={href} key={`${label} ${href}`} rel="noopener noreferrer" target="_blank">
					{label}
				</Link>
			))}
		</Stack>
	);
}

/** A button per choice, the first one the likely answer; nothing for who may not answer. */
function AnswerButtons({
	choices,
	canAnswer,
	refreshing,
	pending,
	answer,
}: Pick<Props, "canAnswer" | "refreshing" | "pending" | "answer"> & { readonly choices: readonly string[] }) {
	const [pressed, setPressed] = useState<string>();
	if (!(canAnswer || refreshing)) return null;
	return (
		<Stack className={styles.choices} direction="row" gap="small" wrap="wrap">
			{choices.map((choice, index) => (
				<Button
					disabled={!canAnswer || (pending && pressed !== choice)}
					hierarchy={index === 0 ? "primary" : "secondary"}
					key={choice}
					onClick={() => {
						setPressed(choice);
						void answer({ choice });
					}}
					pending={pending && pressed === choice}
				>
					{choice}
				</Button>
			))}
		</Stack>
	);
}

/** Builds it as the person says. Not for a no, which is one of the choices: these words go to the agent as they are. */
function OwnWords({ pending, answer }: Pick<Props, "pending" | "answer">) {
	const { t } = useMessages(messages);
	const [words, setWords] = useState("");
	const said = words.trim();
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				if (said !== "") void answer({ choice: said });
			}}
		>
			<Stack align="stretch" gap="small">
				<Field.Root>
					<Field.Label>{t("answerOwn")}</Field.Label>
					<TextArea maxLength={2000} onValueChange={(text: string) => setWords(text)} rows={2} value={words} />
				</Field.Root>
				<Stack align="start">
					<Button disabled={said === "" || pending} hierarchy="secondary" type="submit">
						{t("answerSend")}
					</Button>
				</Stack>
			</Stack>
		</form>
	);
}
