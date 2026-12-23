// The status line as a thing: its view, with every figure, and its settings, where the AI allowance is told.

import {
	type Access,
	RowList,
	type ThingSettingsProps,
	type ThingViewProps,
	useMessages,
	useWatch,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useNow } from "../shared/now.ts";
import { SavedField } from "../shared/saved-field.tsx";
import type { StatusKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { MachineAndAllowanceDetails, type STATUS_READ } from "./own-part.tsx";
import { namesAPlace } from "./place-name.ts";
import styles from "./status.module.css";

/** What the settings read: nothing, for where the allowance is told is known to who may set it only. */
export const SETTINGS_READ = [] as const;

type SettingsProps = Pick<ThingSettingsProps<typeof StatusKind, typeof SETTINGS_READ>, "held" | "readOnly">;

export function StatusSettings({ held, readOnly }: SettingsProps) {
	const may = held.can.configure;
	return may === undefined ? null : <AllowanceFrom may={may} readOnly={readOnly} />;
}

function AllowanceFrom({
	may,
	readOnly,
}: {
	readonly may: Access<typeof StatusKind.contract, "configure">;
	readonly readOnly: boolean;
}) {
	const { t } = useMessages(messages);
	const allowanceFrom = useWatch(may.allowanceFrom);
	if (allowanceFrom === undefined) return null;
	const row = { label: t("allowanceFrom"), description: t("allowanceFromLine") };
	return (
		<RowList>
			{readOnly ? (
				<ValueRow {...row} value={allowanceFrom === "" ? t("allowanceFromNone") : allowanceFrom} />
			) : (
				<SavedField
					{...row}
					owner={may}
					problem={(text) => (namesAPlace(text) ? undefined : t("allowanceFromInvalid"))}
					save={(from, ctx) => may.readAllowanceFrom({ from }, ctx)}
					value={allowanceFrom}
				/>
			)}
		</RowList>
	);
}

export function StatusScreen({ held }: ThingViewProps<typeof StatusKind, typeof STATUS_READ, undefined>) {
	const now = useNow();
	return (
		<div className={styles.page}>
			<div className={styles.details}>
				<MachineAndAllowanceDetails {...held.data} now={now} />
			</div>
		</div>
	);
}
