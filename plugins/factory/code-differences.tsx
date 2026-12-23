// How a factory differs from what is shipped: one line in the settings that names it, and a sheet with the lines of its
// files that differ and the way back.

import { RowList, SheetFrame, useMessages, useSheet, ValueRow } from "@earendil-works/pi-roam/v1/web";
import type { LoopsHere } from "../loops/contract.ts";
import type { MayConfigure } from "./access.ts";
import { codeOf, type Now } from "./code.ts";
import { actsFor, asShipped } from "./code-apply.ts";
import { CodeChange } from "./code-change.tsx";
import { LOOPS } from "./contract.ts";
import { messages } from "./messages.ts";
import { SETTING_WORDS } from "./names.ts";

const SHEET = "differences";

export function Differences({
	now,
	own,
	may,
}: {
	readonly now: Now;
	readonly own: LoopsHere;
	readonly may: MayConfigure | undefined;
}) {
	const { t, locale } = useMessages(messages);
	const sheet = useSheet();
	const code = codeOf(now);
	const shipped = asShipped(code);
	const named = (names: Iterable<string>) => new Intl.ListFormat(locale).format(names);
	const whats = new Set(actsFor(code, shipped, { t }).map(({ what }) => what));
	const lost = LOOPS.filter((loop) => typeof code.loops[loop]?.text === "string").map((loop) =>
		t(SETTING_WORDS[loop]),
	);
	const goes = [t("changesWhat", named(whats)), ...(lost.length === 0 ? [] : [t("takeBackLoses", named(lost))])];
	return (
		<>
			{whats.size === 0 ? null : (
				<RowList>
					<ValueRow
						data={{ "data-factory-differs": String(whats.size) }}
						description={named(whats)}
						label={t("differs")}
						onChoose={() => sheet.open(SHEET)}
					/>
				</RowList>
			)}
			{sheet.isOpen(SHEET) ? (
				<SheetFrame onClose={sheet.close} title={t("differsTitle")}>
					<CodeChange
						ask={{ title: t("takeBackQuestion"), text: goes.join(" ") }}
						from={code}
						place={may === undefined ? undefined : { may, own }}
						press={t("takeBack")}
						same={t("differsNone")}
						to={shipped}
					/>
				</SheetFrame>
			) : null}
		</>
	);
}
