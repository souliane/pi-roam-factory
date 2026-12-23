// The switch of the look before building: whether an agent checks a wish before another one builds it.

import { RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { OnSwitch } from "../shared/on-switch.tsx";
import type { MayConfigure } from "./access.ts";
import { messages } from "./messages.ts";

export function CheckFirst({
	on,
	line,
	may,
}: {
	readonly on: boolean;
	/** What it does, with what is shipped where that differs. */
	readonly line: string;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const name = t("checkFirst");
	return (
		<RowList>
			{may === undefined ? (
				<ValueRow description={line} label={name} value={t(on ? "on" : "off")} />
			) : (
				<OnSwitch
					line={line}
					may={may}
					name={name}
					on={on}
					turn={(check, ctx) => may.changeSettings({ check }, ctx)}
				/>
			)}
		</RowList>
	);
}
