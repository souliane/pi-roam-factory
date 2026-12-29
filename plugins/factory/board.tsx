// The Board: what waits for a person, what an agent works on, what waits for GitHub, and, folded, what is done. A
// question about a line opens right here.

import { Stack, Text } from "@earendil-works/elanor-react";
import type { RequestId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RequestSheet,
	SheetFrame,
	useAction,
	useMessages,
	useRequest,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import { useNow } from "../shared/now.ts";
import type { MayConfigure, MaySwitch } from "./access.ts";
import { Empty, Looking } from "./board-empty.tsx";
import { LaneSection } from "./board-lane.tsx";
import { lanesOf } from "./board-lanes.ts";
import type { Answer } from "./board-line.tsx";
import { LANES, type Loop, type LoopRun, type Repository, type Ticket, type WorkItem } from "./contract.ts";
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
	readonly mayAnswer: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const now = useNow();
	const sheet = useSheet();
	const [asked, setAsked] = useState<RequestId>();
	const bringUp = useAction(mayAnswer);
	const lanes = useMemo(() => lanesOf(items, tickets), [items, tickets]);
	const answer = useMemo(() => {
		const open = (request: RequestId) => {
			setAsked(request);
			sheet.open(QUESTION);
		};
		return mayAnswer === undefined
			? undefined
			: async ({ request, repository, key }: Parameters<Answer>[0]) => {
					if (request !== null) return open(request);
					const brought = await bringUp.run((ctx) => mayAnswer.askNow({ repository, key }, ctx));
					if (brought.kind === "done") open(brought.value.request);
				};
	}, [mayAnswer, bringUp.run, sheet]);
	if (items.length === 0) {
		const on = loops.filter((loop) => loop.on);
		// A loop that is on and hasn't looked yet: what is there isn't known, so nothing is said about it.
		if (runs.some((run) => run.lastRunAt === null && on.some(({ loop }) => loop === run.loop))) return <Looking />;
		return <Empty label={label} maySwitch={maySwitch !== undefined} on={on} />;
	}
	return (
		<div className={styles.lanes}>
			<ErrorLine text={bringUp.error} />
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

/** Below the Board, how many open issues of each repository lack the label: a number to know, which asks for nothing. */
export function Unlabelled({ repositories }: { readonly repositories: readonly Repository[] }) {
	const counted = repositories.filter(({ unlabelled }) => unlabelled !== null);
	return counted.length === 0 ? null : (
		<Stack align="stretch" className={styles.numbers} gap="xSmall">
			{counted.map(({ repository, unlabelled }) => (
				<Text className={styles.quiet} data-factory-unlabelled="" key={repository}>
					{unlabelled}
				</Text>
			))}
		</Stack>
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
