// How a pull request that is ready gets merged: both rules, each with its sentence, one chosen.

import {
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import type { MayConfigure } from "./access.ts";
import { Choices } from "./choices.tsx";
import type { Repository, Settings } from "./contract.ts";
import { messages } from "./messages.ts";
import { Told } from "./setup-notices.tsx";

type Rule = Settings["merge"];

const RULES = ["ask", "by-itself"] as const satisfies readonly Rule[];

const WORDS = {
	ask: { name: "mergeAsk", line: "mergeAskLine" },
	"by-itself": { name: "mergeItself", line: "mergeItselfLine" },
} as const;

export function MergeRule({
	rule,
	shipped,
	repositories,
	may,
}: {
	readonly rule: Rule;
	/** What is shipped, where the rule differs; else empty. */
	readonly shipped: string;
	readonly repositories: readonly Repository[];
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const warned = repositories.filter(({ warnings }) => warnings.length > 0).map(({ repository }) => repository);
	if (may === undefined)
		return (
			<RowList>
				<ValueRow
					description={`${t(WORDS[rule].line)} ${shipped}`.trim()}
					label={t("merging")}
					value={t(WORDS[rule].name)}
				/>
			</RowList>
		);
	return (
		<>
			<RowHeading>{t("merging")}</RowHeading>
			<Choices
				label={t("merging")}
				onChoose={(merge) => void action.overlap((ctx) => may.changeSettings({ merge }, ctx))}
				options={RULES.map((value) => ({ value, name: t(WORDS[value].name), line: t(WORDS[value].line) }))}
				value={rule}
			/>
			{shipped === "" ? null : <RowNote>{shipped}</RowNote>}
			{rule !== "by-itself" || warned.length === 0 ? null : (
				<Told semantic="warning">{t("mergeWarned", warned.join(", "))}</Told>
			)}
			<ErrorLine text={action.error} />
		</>
	);
}
