// What files would change, line by line, before anything does. Each change is made by itself: one that is refused says
// why and stays in the list, and the others go on.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowHeading,
	SheetFrame,
	useAction,
	useErrorText,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import type { LoopsHere } from "../loops/contract.ts";
import { deviceZone } from "../shared/when.ts";
import type { MayConfigure } from "./access.ts";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import { type Change, keyOf, make } from "./code-change.ts";
import { type Offers, type Plan, planOf } from "./code-plan.ts";
import type { Problem, Read } from "./code-read.ts";
import { changeWords, type ProviderName, providerNames } from "./code-words.ts";
import { messages } from "./messages.ts";
import { problemWords } from "./problem-words.ts";
import { ChangeLink } from "./skill-set-link.tsx";
import { TextChange } from "./text-change.tsx";

export function ImportSheet({
	read,
	now,
	own,
	workspace,
	may,
	onClose,
	onMade,
}: {
	readonly read: Pick<Read, "code" | "problems">;
	readonly now: Now;
	readonly own: LoopsHere;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
	readonly onClose: () => void;
	/** Once every change was made. */
	readonly onMade?: () => void;
}) {
	const { t } = useMessages(messages);
	const models = useSessionModels(workspace, "new");
	const offers: Offers = ({ provider, model }) =>
		models.kind === "ready" &&
		models.rows.some((row) => row.provider === provider && row.models.some((each) => each.model === model));
	const plan = planOf(codeOf(now), read.code, offers);
	return (
		<SheetFrame onClose={onClose} title={t("fileReadTitle")}>
			{models.kind === "loading" && plan.noModel.length > 0 ? (
				<Text role="status">{t("fileModels")}</Text>
			) : (
				<Planned
					may={may}
					onMade={onMade}
					own={own}
					plan={plan}
					problems={read.problems}
					provider={providerNames(models.kind === "ready" ? models.rows : [])}
				/>
			)}
		</SheetFrame>
	);
}

function Planned({
	plan: { changes, noModel, twice },
	problems,
	may,
	own,
	provider,
	onMade,
}: {
	readonly plan: Plan;
	readonly problems: readonly Problem[];
	readonly may: MayConfigure;
	readonly own: LoopsHere;
	readonly provider: ProviderName;
	readonly onMade: (() => void) | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const errorText = useErrorText();
	const [refused, setRefused] = useState<ReadonlyMap<string, string>>(new Map());
	const makeAll = () =>
		action.run(async (ctx) => {
			const errors = new Map<string, string>();
			for (const change of changes) {
				try {
					await make(change, { may, own }, ctx);
				} catch (error) {
					errors.set(keyOf(change), errorText(error));
				}
			}
			setRefused(errors);
			if (errors.size === 0) onMade?.();
		});
	return (
		<Stack align="stretch" gap="medium">
			<Text role="status">{t(changes.length === 0 ? "fileSame" : "fileKeeps")}</Text>
			<ul className={styles.changes} data-factory-planned="">
				{changes.map((change) => (
					<PlannedChange
						change={change}
						key={keyOf(change)}
						provider={provider}
						refused={refused.get(keyOf(change))}
					/>
				))}
			</ul>
			<NotTaken noModel={noModel} problems={problems} twice={twice} />
			<ErrorLine text={action.error} />
			{changes.length === 0 ? null : (
				<div className={styles.foot}>
					<Button onClick={() => void makeAll()} pending={action.pending}>
						{t("fileApply", changes.length)}
					</Button>
				</div>
			)}
		</Stack>
	);
}

function PlannedChange({
	change,
	provider,
	refused,
}: {
	readonly change: Change;
	readonly provider: ProviderName;
	readonly refused: string | undefined;
}) {
	const reader = useMessages(messages);
	const { t } = reader;
	const { what, from, to, texts } = changeWords(change, { ...reader, provider, readerZone: deviceZone() });
	return (
		<li className={styles.change}>
			<Text className={styles.what}>{what}</Text>
			{to === undefined ? null : (
				<Text className={styles.quiet}>{from === undefined ? to : t("fileFromTo", from, to)}</Text>
			)}
			{texts === undefined ? null : <TextChange from={texts.from} to={texts.to} what={what} />}
			<ChangeLink change={change} />
			<ErrorLine text={refused} />
		</li>
	);
}

function NotTaken({
	problems,
	noModel,
	twice,
}: Pick<Plan, "noModel" | "twice"> & { readonly problems: readonly Problem[] }) {
	const texts = useMessages(messages);
	const { t } = texts;
	const all = [
		...problems.map((problem) => problemWords(problem, texts)),
		...noModel.map(({ change, model }) => t("fileNoModel", changeWords(change, texts).what, model.model)),
		...twice.map((name) => t("fileNameTwice", name)),
	];
	if (all.length === 0) return null;
	return (
		<section aria-label={t("fileNotTaken")}>
			<RowHeading>{t("fileNotTaken")}</RowHeading>
			<ul className={styles.changes}>
				{[...new Set(all)].map((problem) => (
					<li className={styles.change} key={problem}>
						<Text className={styles.quiet}>{problem}</Text>
					</li>
				))}
			</ul>
		</section>
	);
}
