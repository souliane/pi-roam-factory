// The card about new values, from the repository with the factory's code or from a new version of the plugin: each with
// the value here and the new one, and the answers: take all, choose, or keep mine.

import { Button, Checkbox, Link, SelectionControlAndLabel, Stack, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { ErrorLine, type RequestFormProps, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import { deviceZone } from "../shared/when.ts";
import styles from "./code.module.css";
import { type Change, keyOf } from "./code-change.ts";
import { changesIn } from "./code-stored.ts";
import type { CodeQuestion } from "./code-sync.ts";
import { changeWords, type ProviderName, providerNames } from "./code-words.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { ChangeLink } from "./skill-set-link.tsx";
import { TextChange } from "./text-change.tsx";
import { webAddress } from "./web-address.ts";

type Props = RequestFormProps<Static<typeof CodeQuestion.input>, Static<typeof CodeQuestion.answer>>;

/** The question itself. */
export function CodeQuestionLine({ input: { about, repository, changes } }: Pick<Props, "input">) {
	const { t } = useMessages(messages);
	return about === "repository" ? t("codeNews", changes.length, repository) : t("shippedNews", changes.length);
}

export function CodeQuestionCard({
	workspace,
	input,
	status,
	mine,
	canAnswer,
	refreshing,
	pending,
	failed,
	answer,
}: Props) {
	const { t } = useMessages(messages);
	// `null`: not choosing one by one.
	const [chosen, setChosen] = useState<readonly string[] | null>(null);
	const changes = changesIn(input.changes);
	const models = useSessionModels(workspace, "new");
	const provider = providerNames(models.kind === "ready" ? models.rows : []);
	const href = webAddress(input.url);
	const pick = (key: string, on: boolean) =>
		setChosen((before) => (on ? [...(before ?? []), key] : (before ?? []).filter((each) => each !== key)));
	return (
		<Stack align="stretch" className={look.look} data-factory-code-question="" gap="medium">
			<ul className={styles.changes}>
				{changes.map((change) => (
					<NewValue change={change} chosen={chosen} key={keyOf(change)} pick={pick} provider={provider} />
				))}
			</ul>
			{href === undefined ? null : (
				<Link href={href} rel="noopener noreferrer" target="_blank">
					{t("codeAtCommit")}
				</Link>
			)}
			{status === "resolved" && mine ? <Text>{t("codeAnswered", mine.take.length)}</Text> : null}
			<ErrorLine text={failed && canAnswer ? t("answerFailed") : undefined} />
			{canAnswer || refreshing ? (
				<Answers
					busy={!canAnswer || pending}
					chosen={chosen}
					onChoose={() => setChosen([])}
					onTake={(take) => void answer({ take: [...take] })}
					keys={changes.map(keyOf)}
				/>
			) : null}
		</Stack>
	);
}

function Answers({
	keys,
	chosen,
	busy,
	onChoose,
	onTake,
}: {
	readonly keys: readonly string[];
	readonly chosen: readonly string[] | null;
	readonly busy: boolean;
	readonly onChoose: () => void;
	readonly onTake: (keys: readonly string[]) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<Stack direction="row" gap="small" wrap="wrap">
			{chosen === null ? (
				<Button disabled={busy} onClick={() => onTake(keys)}>
					{t("codeTakeAll")}
				</Button>
			) : (
				<Button disabled={busy || chosen.length === 0} onClick={() => onTake(chosen)}>
					{t("codeTakeChosen", chosen.length)}
				</Button>
			)}
			{chosen === null && keys.length > 1 ? (
				<Button disabled={busy} hierarchy="secondary" onClick={onChoose}>
					{t("codeChoose")}
				</Button>
			) : null}
			<Button disabled={busy} hierarchy="secondary" onClick={() => onTake([])}>
				{t("codeKeep")}
			</Button>
		</Stack>
	);
}

function NewValue({
	change,
	chosen,
	pick,
	provider,
}: {
	readonly change: Change;
	readonly chosen: readonly string[] | null;
	readonly pick: (key: string, on: boolean) => void;
	readonly provider: ProviderName;
}) {
	const reader = useMessages(messages);
	const { what, from, to, texts } = changeWords(change, { ...reader, provider, readerZone: deviceZone() });
	const key = keyOf(change);
	const values = from === undefined ? to : reader.t("fileFromTo", from, to ?? "");
	return (
		<li className={styles.change}>
			{chosen === null ? (
				<Text className={styles.what}>{what}</Text>
			) : (
				<SelectionControlAndLabel
					className={styles.pick}
					control={
						<Checkbox.Root checked={chosen.includes(key)} onCheckedChange={(on) => pick(key, on)}>
							<Checkbox.Indicator />
						</Checkbox.Root>
					}
				>
					{what}
				</SelectionControlAndLabel>
			)}
			<div className={chosen === null ? undefined : styles.picked}>
				{values === undefined ? null : <Text className={styles.quiet}>{values}</Text>}
				{texts === undefined ? null : <TextChange from={texts.from} to={texts.to} what={what} />}
				<ChangeLink change={change} />
			</div>
		</li>
	);
}
