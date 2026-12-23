// A list's own view and its settings.

import {
	ErrorLine,
	PickRow,
	RowList,
	type ThingSettingsProps,
	type ThingViewProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { lengthInWords } from "../shared/when.ts";
import { adderOf } from "./access.ts";
import type { LoopsKind } from "./contract.ts";
import styles from "./loops.module.css";
import type { LOOPS_READ } from "./loops-at.tsx";
import { LoopsList } from "./loops-list.tsx";
import { messages } from "./messages.ts";

export function LoopsScreen({ workspace, held }: ThingViewProps<typeof LoopsKind, typeof LOOPS_READ, undefined>) {
	const { data, can } = held;
	return (
		<div className={styles.page}>
			<LoopsList
				adder={adderOf(can.configure)}
				loops={data.loops}
				may={can.switch}
				mayConfigure={can.configure}
				workspace={workspace}
			/>
		</div>
	);
}

/** What the settings read. */
export const SETTINGS_READ = ["keepDays"] as const;

/** The days offered; other ones are offered beside them. */
const DAYS = [0, 1, 3, 7, 14, 30, 90];

export function LoopsSettings({ held, readOnly }: ThingSettingsProps<typeof LoopsKind, typeof SETTINGS_READ>) {
	const { t, locale } = useMessages(messages);
	const { keepDays } = held.data;
	const may = readOnly ? undefined : held.can.configure;
	const action = useAction(may);
	return (
		<>
			<RowList>
				<PickRow
					data={{ "data-loops-keep": "" }}
					description={t("keepDaysLine")}
					label={t("keepDays")}
					onPick={
						may === undefined
							? undefined
							: (days) => void action.overlap((ctx) => may.keepFor({ days: Number(days) }, ctx))
					}
					options={[...new Set([...DAYS, keepDays])]
						.sort((a, b) => a - b)
						.map((days) => ({
							value: String(days),
							label: days === 0 ? t("keepDaysNone") : lengthInWords(days * 24 * 60, locale),
						}))}
					value={String(keepDays)}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}
