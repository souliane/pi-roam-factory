// The question card: the choices as radio buttons and always a text box for any other answer, in the transcript and the
// Inbox (the same component, `compact` or not); with no choices, the text box alone. The answer is one text: the choice
// picked, or what was typed. Picking a choice clears the box and typing clears the pick, so the person always sees
// which one will be sent. A card its agent closed says why: the person answered in the chat, with the words the
// agent took down (no answer given on the card), or the agent took the question back.

import {
	Button,
	Field,
	Fieldset,
	Form,
	Notice,
	Radio,
	SelectionControlAndLabel,
	Separator,
	Stack,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { type RequestFormProps, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import { useTakesPresses } from "../shared/just-appeared.ts";
import { ANSWER_MAX, type ChoiceQuestion } from "./contract.ts";
import { CopyList } from "./copy-list.tsx";
import { LinkList } from "./link-list.tsx";
import { isAsSeen, listedAs } from "./links.ts";
import { messages } from "./messages.ts";
import { ChatAnswer } from "./own.ts";

type Props = RequestFormProps<Static<typeof ChoiceQuestion.input>, Static<typeof ChoiceQuestion.answer>>;

/** The text to send for what is picked and typed: the typed text when there is some, else the pick. */
function answerText(picked: string, typed: string): string {
	return typed.trim() === "" ? picked : typed;
}

/** Whether `text` can be sent: something, within the answer's limit. */
function sendable(text: string): boolean {
	return text.trim() !== "" && text.length <= ANSWER_MAX;
}

/** The card: the question's links and its texts to copy, always, and what its status leaves to do. */
export function ChoiceForm(props: Props) {
	// A question stored earlier may hold a link that is refused now, or listed under its address.
	const links = (props.input.links ?? []).flatMap((link) => listedAs(link) ?? []);
	const copies = (props.input.copies ?? []).filter(isAsSeen);
	if (links.length === 0 && copies.length === 0) return <Answering {...props} />;
	return (
		<Stack align="stretch" gap={props.compact ? "small" : "medium"}>
			{links.length === 0 ? null : <LinkList links={links} />}
			{copies.length === 0 ? null : <CopyList texts={copies} />}
			<Answering {...props} />
		</Stack>
	);
}

/** What the card shows below those: the form, or how the question was settled. */
function Answering(props: Props) {
	const { t } = useMessages(messages);
	const { request, compact, status, mine, canAnswer, refreshing } = props;
	const takesPresses = useTakesPresses(request);
	if (!compact && !refreshing && status === "resolved" && mine)
		return <Answered label={t("answerLabel")} text={mine.text} />;
	if (status === "closed") return <ClosedByAgent request={request} />;
	// While it refreshes only the person's own draft stays; its actions wait for a fresh read.
	return canAnswer || refreshing ? <AnswerForm {...props} canAnswer={canAnswer && takesPresses} /> : null;
}

/** What is picked or typed, of which one stands: a pick clears the box, typing clears the pick. */
function useAnswer({ input, draft, setDraft }: Pick<Props, "input" | "draft" | "setDraft">) {
	const choices = [...new Set(input.choices ?? [])];
	const drafted = draft?.text ?? "";
	// A resumed draft is a choice when it is exactly one, else typed text.
	const [picked, setPicked] = useState(() => (choices.includes(drafted) ? drafted : ""));
	const [typed, setTyped] = useState(() => (choices.includes(drafted) ? "" : drafted));
	return {
		choices,
		picked,
		typed,
		text: answerText(picked, typed),
		pick: (choice: string) => {
			setPicked(choice);
			setTyped("");
			setDraft({ text: choice });
		},
		type: (value: string) => {
			setTyped(value);
			setPicked("");
			setDraft({ text: value });
		},
	};
}

type AnswerState = ReturnType<typeof useAnswer>;

function AnswerForm(props: Props) {
	const { t } = useMessages(messages);
	const { compact, canAnswer, answer, pending, failed } = props;
	const errorId = useId();
	const [invalid, setInvalid] = useState(false);
	const given = useAnswer(props);
	const { text } = given;
	const isRefused = invalid || text.length > ANSWER_MAX;
	const describedBy = canAnswer && (isRefused || failed) ? errorId : undefined;
	const fields = { ...given, compact, pending, invalid, isRefused, describedBy, onChange: () => setInvalid(false) };
	const submit = () => {
		if (!canAnswer || pending) return;
		if (sendable(text)) void answer({ text });
		else setInvalid(true);
	};
	return (
		<Form onFormSubmit={submit}>
			<Stack align="stretch" gap={compact ? "small" : "medium"}>
				{given.choices.length > 0 ? <Choices {...fields} /> : null}
				<OtherAnswer {...fields} />
				{describedBy === undefined ? null : (
					<Notice.Root live={false} semantic="negative">
						<Notice.Icon />
						<Notice.Title role="alert">
							<span id={describedBy}>{t(isRefused ? "invalid" : "failed")}</span>
						</Notice.Title>
					</Notice.Root>
				)}
				<Actions {...props} text={text} />
			</Stack>
		</Form>
	);
}

type FieldProps = AnswerState & {
	readonly compact: boolean;
	readonly pending: boolean;
	/** The answer was sent and is none. */
	readonly invalid: boolean;
	/** It can't be sent as it is. */
	readonly isRefused: boolean;
	/** The notice that says what is wrong. */
	readonly describedBy: string | undefined;
	/** The person changes the answer: what was wrong with it is past. */
	readonly onChange: () => void;
};

/** The offered choices as radio buttons. */
function Choices({ choices, picked, pick, compact, pending, invalid, describedBy, onChange }: FieldProps) {
	const { t } = useMessages(messages);
	const change = (choice: string) => {
		onChange();
		pick(choice);
	};
	return (
		<Fieldset.Root
			disabled={pending}
			render={
				<Radio.Group
					aria-label={t("answerLabel")}
					aria-describedby={describedBy}
					aria-invalid={invalid}
					onValueChange={change}
					value={picked}
				/>
			}
		>
			<Stack align="stretch" gap={compact ? "xxSmall" : "small"}>
				{choices.map((choice) => (
					<SelectionControlAndLabel
						key={choice}
						control={
							<Radio.Root data-choice-option={choice} value={choice}>
								<Radio.Indicator />
							</Radio.Root>
						}
					>
						{choice}
					</SelectionControlAndLabel>
				))}
			</Stack>
		</Fieldset.Root>
	);
}

/** The text box for any other answer. */
function OtherAnswer({ typed, type, compact, pending, isRefused, describedBy, onChange }: FieldProps) {
	const { t } = useMessages(messages);
	const change = (value: string) => {
		onChange();
		type(value);
	};
	return (
		<Field.Root invalid={isRefused}>
			<TextArea
				data-choice-other
				aria-describedby={describedBy}
				aria-label={t("otherLabel")}
				placeholder={t("otherLabel")}
				disabled={pending}
				onValueChange={change}
				rows={compact ? 2 : 3}
				value={typed}
			/>
		</Field.Root>
	);
}

function Actions({ compact, canAnswer, decline, pending, text }: Props & { readonly text: string }) {
	const { t } = useMessages(messages);
	const isUnsendable = text.length > ANSWER_MAX || (compact && !sendable(text));
	return (
		<Stack align="end">
			<Stack align="center" direction="row" gap="small" wrap="wrap">
				<Button type="button" disabled={pending || !canAnswer} hierarchy="tertiary" onClick={() => void decline()}>
					{t("decline")}
				</Button>
				<Button disabled={!canAnswer || isUnsendable} pending={pending} type="submit">
					{t(pending ? "submitting" : "submit")}
				</Button>
			</Stack>
		</Stack>
	);
}

/** What its agent closed the card with: the chat's answer, or why it was taken back; nothing on one closed otherwise. */
function ClosedByAgent({ request }: Pick<Props, "request">) {
	const { t } = useMessages(messages);
	const hold = useHeld(ChatAnswer, { request }, CLOSED);
	if (hold.kind !== "ready") return null;
	const { chat, takenBack } = hold.held.data;
	if (takenBack !== "")
		return (
			<Stack align="stretch" gap="small">
				<Separator />
				<Text>{t("takenBack", takenBack)}</Text>
			</Stack>
		);
	return chat === null ? null : <Answered label={t("chatAnswer")} text={chat.text} />;
}

const CLOSED = ["chat", "takenBack"] as const;

/** A settled card's answer under its question: where it came from, and its words. */
function Answered({ label, text }: { readonly label: string; readonly text: string }) {
	return (
		<Stack align="stretch" gap="small">
			<Separator />
			<Text>{label}</Text>
			<Text>{text}</Text>
		</Stack>
	);
}
