// How much the factory does by itself: whether it asks before each merge. Both answers, each with its sentence, and below
// them for which repositories that holds and what always asks.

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

/** More repositories than this are counted, not named. */
const MOST_NAMES = 3;

const WORDS = {
	ask: { name: "mergeAsk", line: "mergeAskLine" },
	"by-itself": { name: "mergeItself", line: "mergeItselfLine" },
} as const;

export function MergeRule({
	rule,
	repositories,
	may,
}: {
	readonly rule: Rule;
	readonly repositories: readonly Repository[];
	readonly may: MayConfigure | undefined;
}) {
	const { t, locale } = useMessages(messages);
	const action = useAction(may);
	const warned = repositories.filter(({ warnings }) => warnings.length > 0).map(({ repository }) => repository);
	const names = repositories.map(({ repository }) => repository);
	const held = names.length > MOST_NAMES ? undefined : new Intl.ListFormat(locale).format(names);
	const limits = `${held === undefined ? t("mergeHoldsAll", names.length) : t("mergeHolds", held)} ${t("mergeAlways")}`;
	if (may === undefined)
		return (
			<RowList>
				<ValueRow
					description={`${t(WORDS[rule].line)} ${limits}`}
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
			<RowNote>{limits}</RowNote>
			{rule !== "by-itself" || warned.length === 0 ? null : (
				<Told semantic="warning">{t("mergeWarned", warned.join(", "))}</Told>
			)}
			<ErrorLine text={action.error} />
		</>
	);
}
