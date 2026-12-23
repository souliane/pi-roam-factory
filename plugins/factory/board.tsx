// The Board: what waits for a person, what an agent works on, what waits for GitHub, and, folded, what is done. A
// question about a line opens right here.

import { Stack } from "@earendil-works/elanor-react";
import type { RequestId } from "@earendil-works/pi-roam/v1";
import { RequestSheet, SheetFrame, useMessages, useRequest, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import { useNow } from "../shared/now.ts";
import type { MaySwitch } from "./access.ts";
import { Empty, Looking } from "./board-empty.tsx";
import { LaneSection } from "./board-lane.tsx";
import { lanesOf } from "./board-lanes.ts";
import { LANES, type Loop, type LoopRun, type Ticket, type WorkItem } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

/** The question's sheet. */
const QUESTION = "question";

export function Board({
	items,
	tickets,
	loops,
	runs,
	label,
	maySwitch,
	mayAnswer,
}: {
	readonly items: readonly WorkItem[];
	readonly tickets: readonly Ticket[];
	readonly loops: readonly Loop[];
	readonly runs: readonly LoopRun[];
	/** The label of the issues the factory builds. */
	readonly label: string;
	readonly maySwitch: MaySwitch | undefined;
	readonly mayAnswer: boolean;
}) {
	const { t } = useMessages(messages);
	const now = useNow();
	const sheet = useSheet();
	const [asked, setAsked] = useState<RequestId>();
	const lanes = useMemo(() => lanesOf(items, tickets), [items, tickets]);
	const answer = useMemo(
		() =>
			mayAnswer
				? (request: RequestId) => {
						setAsked(request);
						sheet.open(QUESTION);
					}
				: undefined,
		[mayAnswer, sheet],
	);
	if (items.length === 0) {
		const on = loops.filter((loop) => loop.on);
		// A loop that is on and hasn't looked yet: what is there isn't known, so nothing is said about it.
		if (runs.some((run) => run.lastRunAt === null && on.some(({ loop }) => loop === run.loop))) return <Looking />;
		return <Empty label={label} maySwitch={maySwitch !== undefined} on={on} />;
	}
	return (
		<div className={styles.lanes}>
			{LANES.map((lane) => (
				<LaneSection answer={answer} entries={lanes[lane]} key={lane} lane={lane} maySwitch={maySwitch} now={now} />
			))}
			{asked !== undefined && sheet.isOpen(QUESTION) ? (
				<SheetFrame onClose={sheet.close} title={t("cardTitle")}>
					<Question request={asked} />
				</SheetFrame>
			) : null}
		</div>
	);
}

/** The question about a line, as the Inbox shows it. */
function Question({ request }: { readonly request: RequestId }) {
	const state = useRequest(request);
	return (
		<Stack align="stretch" gap="large">
			<RequestSheet state={state} />
		</Stack>
	);
}
