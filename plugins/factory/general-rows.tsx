// The settings of the whole factory that are one value each: how many agents work at once, the label, how long sessions
// are kept, whether chats hand their work over, and the private words.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	PickRow,
	RowHeading,
	RowList,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { SavedField } from "../shared/saved-field.tsx";
import { lengthInWords } from "../shared/when.ts";
import type { MayConfigure } from "./access.ts";
import type { Settings } from "./contract.ts";
import { HandOverRow } from "./hand-over-row.tsx";
import { messages } from "./messages.ts";
import { PrivateWordsRow } from "./private-words.tsx";

const AGENTS = Array.from({ length: 10 }, (_, index) => ({ value: String(index + 1), label: String(index + 1) }));

/** The days offered; other ones set elsewhere are offered beside them. */
const KEEP_DAYS = [0, 1, 3, 7, 14, 30, 90];

const LABEL_MAX = 50;

type Props = {
	readonly settings: Settings;
	readonly may: MayConfigure | undefined;
};

export function GeneralRows({ settings, may, workspace }: Props & { readonly workspace: WorkspaceId }) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const pick = (agents: number) =>
		may === undefined ? undefined : action.overlap((ctx) => may.changeSettings({ agents }, ctx));
	return (
		<section aria-label={t("general")} data-factory-general="">
			<RowHeading>{t("general")}</RowHeading>
			<RowList>
				<PickRow
					data={{ "data-factory-agents": "" }}
					description={t("agentsLine")}
					label={t("agents")}
					onPick={may === undefined ? undefined : (agents) => void pick(Number(agents))}
					options={AGENTS}
					value={String(settings.agents)}
				/>
				<LabelRow may={may} settings={settings} />
				<KeepRow may={may} settings={settings} />
				<HandOverRow line={t("chatsHandOverLine")} may={may} on={settings.chatsHandOver} workspace={workspace} />
				<PrivateWordsRow may={may} words={settings.privateWords} />
			</RowList>
			<ErrorLine text={action.error} />
		</section>
	);
}

function LabelRow({ settings: { label }, may }: Props) {
	const { t } = useMessages(messages);
	const line = t("labelLine");
	if (may === undefined) return <ValueRow description={line} label={t("label")} value={label} />;
	return (
		<SavedField
			description={line}
			label={t("label")}
			owner={may}
			problem={(text) => (text === "" || text.length > LABEL_MAX ? t("labelInvalid") : undefined)}
			save={(next, ctx) => may.changeSettings({ label: next }, ctx)}
			value={label}
		/>
	);
}

function KeepRow({ settings: { keepDays }, may }: Props) {
	const { t, locale } = useMessages(messages);
	const action = useAction(may);
	const pick = (days: number) =>
		may === undefined ? undefined : action.overlap((ctx) => may.changeSettings({ keepDays: days }, ctx));
	const offered = [...new Set([...KEEP_DAYS, keepDays])].sort((a, b) => a - b);
	return (
		<PickRow
			data={{ "data-factory-keep": "" }}
			description={t("keepDaysLine")}
			label={t("keepDays")}
			onPick={may === undefined ? undefined : (days) => void pick(Number(days))}
			options={offered.map((days) => ({
				value: String(days),
				label: days === 0 ? t("keepDaysNone") : lengthInWords(days * 24 * 60, locale),
			}))}
			value={String(keepDays)}
		/>
	);
}
