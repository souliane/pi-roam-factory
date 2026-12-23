// The ready-made loops, each with what it does: one press adds it, off, and opens it to be made one's own.

import { Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, RowList, useAction, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { deviceZone } from "../shared/when.ts";
import type { Adder } from "./access.ts";
import { LOOP_TEMPLATES, type LoopId, type LoopTemplate } from "./contract.ts";
import styles from "./loops.module.css";
import { messages } from "./messages.ts";
import { TEMPLATES } from "./templates.generated.ts";

const WORDS = {
	"press-review": { name: "pressReview", line: "pressReviewLine" },
	"architecture-review": { name: "architectureReview", line: "architectureReviewLine" },
	"bug-hunt": { name: "bugHunt", line: "bugHuntLine" },
	"tidy-issues": { name: "tidyIssues", line: "tidyIssuesLine" },
	"docs-check": { name: "docsCheck", line: "docsCheckLine" },
	"package-updates": { name: "packageUpdates", line: "packageUpdatesLine" },
	"forgotten-branches": { name: "forgottenBranches", line: "forgottenBranchesLine" },
} as const satisfies Record<LoopTemplate["template"], object>;

export function ReadyMade({
	adder,
	onAdded,
}: {
	readonly adder: Adder;
	/** `undefined`: the first loop of a place, which shows with the place's new list. */
	readonly onAdded: (loop: LoopId | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(adder.owner);
	const add = async (name: string, { template, when }: LoopTemplate) => {
		const instruction = TEMPLATES[template] ?? "";
		const added = await action.run((ctx) =>
			adder.add({ name, instruction, when: { ...when, zone: deviceZone() } }, ctx),
		);
		if (added.kind === "done") onAdded(added.value);
	};
	return (
		<Stack align="stretch" gap="small">
			<Text className={styles.quiet}>{t("readyMadeLine")}</Text>
			<RowList>
				{LOOP_TEMPLATES.map((each) => {
					const words = WORDS[each.template];
					const name = t(words.name);
					return (
						<ValueRow
							data={{ "data-loop-template": each.template }}
							description={t(words.line)}
							key={each.template}
							label={name}
							onChoose={() => {
								if (!action.pending) void add(name, each);
							}}
						/>
					);
				})}
			</RowList>
			<ErrorLine text={action.error} />
		</Stack>
	);
}
