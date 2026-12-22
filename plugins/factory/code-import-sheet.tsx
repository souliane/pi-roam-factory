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
import type { MayConfigure } from "./access.ts";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import { type Change, keyOf, make, type Place } from "./code-change.ts";
import { type Offers, type Plan, planOf } from "./code-plan.ts";
import type { Problem, Read } from "./code-read.ts";
import { useChangeWords } from "./code-words.tsx";
import { messages } from "./messages.ts";
import { useProblemWords } from "./problem-words.ts";
import { TextChange } from "./text-change.tsx";

export function ImportSheet({
	read,
	now,
	workspace,
	may,
	onClose,
}: {
	readonly read: Read;
	readonly now: Now;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
	readonly onClose: () => void;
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
				<Planned place={{ may, ownLoops: now.ownLoops }} plan={plan} problems={read.problems} />
			)}
		</SheetFrame>
	);
}

function Planned({
	plan: { changes, ...left },
	problems,
	place,
}: {
	readonly plan: Plan;
	readonly problems: readonly Problem[];
	readonly place: Place;
}) {
	const { t } = useMessages(messages);
	const isWhole = [problems, ...Object.values(left)].every((list) => list.length === 0);
	const nothing = isWhole ? "fileSame" : "fileNothing";
	const action = useAction(place.may);
	const errorText = useErrorText();
	const [refused, setRefused] = useState<ReadonlyMap<string, string>>(new Map());
	const makeAll = () =>
		action.run(async (ctx) => {
			const errors = new Map<string, string>();
			for (const change of changes) {
				try {
					await make(change, place, ctx);
				} catch (error) {
					errors.set(keyOf(change), errorText(error));
				}
			}
			setRefused(errors);
		});
	return (
		<Stack align="stretch" gap="medium">
			<Text role="status">{t(changes.length === 0 ? nothing : "fileKeeps")}</Text>
			<ul className={styles.changes} data-factory-planned="">
				{changes.map((change) => (
					<PlannedChange change={change} key={keyOf(change)} refused={refused.get(keyOf(change))} />
				))}
			</ul>
			<NotTaken {...left} problems={problems} />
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

function PlannedChange({ change, refused }: { readonly change: Change; readonly refused: string | undefined }) {
	const { what, from, to, texts } = useChangeWords()(change);
	return (
		<li className={styles.change}>
			<Text className={styles.what}>{what}</Text>
			{to === undefined ? null : (
				<Text className={styles.quiet}>
					{from === undefined ? null : <>{from} → </>}
					{to}
				</Text>
			)}
			{texts === undefined ? null : <TextChange from={texts.from} to={texts.to} what={what} />}
			<ErrorLine text={refused} />
		</li>
	);
}

function NotTaken({
	problems,
	noModel,
	twice,
	noNew,
}: Omit<Plan, "changes"> & { readonly problems: readonly Problem[] }) {
	const { t } = useMessages(messages);
	const problemWords = useProblemWords();
	const changeWords = useChangeWords();
	const all = [
		...problems.map(problemWords),
		...noModel.map(({ change, model }) => t("fileNoModel", changeWords(change).what, model.model)),
		...twice.map((name) => t("fileNameTwice", name)),
		...noNew.map((name) => t("fileNoNewLoop", name)),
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
