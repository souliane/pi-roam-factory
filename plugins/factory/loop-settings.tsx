// How often each loop looks at GitHub, in the settings.

import { ErrorLine, PickRow, RowHeading, RowList, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { lengthInWords } from "../shared/when.ts";
import type { MayConfigure } from "./access.ts";
import type { Loop } from "./contract.ts";
import { useLoopName } from "./loops.tsx";
import { messages } from "./messages.ts";

/** The lengths offered, in minutes; one set elsewhere is offered beside them. */
const MINUTES = [2, 5, 10, 15, 30, 60, 120, 240, 720, 1440];

/** Adds to a row's sentence what is shipped, where the row's value differs. */
export type Shipped = (key: string, line: string) => string;

export function LoopTimes({
	loops,
	shipped,
	may,
}: {
	readonly loops: readonly Loop[];
	readonly shipped: Shipped;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	return (
		<section aria-label={t("oftenTitle")}>
			<RowHeading>{t("oftenTitle")}</RowHeading>
			{loops.map((loop) => (
				<LoopTime key={loop.loop} loop={loop} may={may} note={shipped(`loops.${loop.loop}.everyMinutes`, "")} />
			))}
		</section>
	);
}

function LoopTime({
	loop,
	note,
	may,
}: {
	readonly loop: Loop;
	readonly note: string;
	readonly may: MayConfigure | undefined;
}) {
	const { t, locale } = useMessages(messages);
	const name = useLoopName(loop.loop);
	const action = useAction(may);
	const lengths = [...new Set([...MINUTES, loop.everyMinutes])].sort((a, b) => a - b);
	const pick = (everyMinutes: number) =>
		may === undefined ? undefined : action.overlap((ctx) => may.changeLoop({ loop: loop.loop, everyMinutes }, ctx));
	return (
		<>
			<RowList>
				<PickRow
					data={{ "data-factory-every": loop.loop }}
					description={note === "" ? undefined : note}
					label={name}
					onPick={may === undefined ? undefined : (minutes) => void pick(Number(minutes))}
					options={lengths.map((minutes) => ({
						value: String(minutes),
						label: t("every", lengthInWords(minutes, locale)),
					}))}
					value={String(loop.everyMinutes)}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}
