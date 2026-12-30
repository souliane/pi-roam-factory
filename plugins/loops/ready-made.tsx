// The ready-made loops, each with what it does: one press opens it as a new loop to be made one's own. Saving adds it.

import { Stack, Text } from "@earendil-works/elanor-react";
import { RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import styles from "../shared/page.module.css";
import { LOOP_TEMPLATES, type LoopTemplate } from "./contract.ts";
import { type Draft, EMPTY } from "./draft.ts";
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

export function ReadyMade({ onPick }: { readonly onPick: (template: LoopTemplate["template"], draft: Draft) => void }) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" gap="small">
			<Text className={styles.quiet}>{t("readyMadeLine")}</Text>
			<RowList>
				{LOOP_TEMPLATES.map(({ template, when }) => {
					const words = WORDS[template];
					const name = t(words.name);
					return (
						<ValueRow
							data={{ "data-loop-template": template }}
							description={t(words.line)}
							key={template}
							label={name}
							onChoose={() =>
								onPick(template, { ...EMPTY, ...when, name, instruction: TEMPLATES[template] ?? "" })
							}
						/>
					);
				})}
			</RowList>
		</Stack>
	);
}
