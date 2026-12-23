// The Loops: each with its switch, how often it looks and Run now, and, per repository, its last and next run in words,
// what it did, or why it failed and what to do.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, RowList, useAction, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { OnSwitch } from "../shared/on-switch.tsx";
import { RunTimes } from "../shared/run-times.tsx";
import { lengthInWords } from "../shared/when.ts";
import type { MaySwitch } from "./access.ts";
import type { Loop, LoopRun } from "./contract.ts";
import { Fold } from "./fold.tsx";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { loopName } from "./names.ts";
import styles from "./pages.module.css";
import { About, Told, WhatNext } from "./setup-notices.tsx";

/** With more repositories than this, only the failed ones show at once. */
const UNFOLDED = 3;

type Reader = {
	readonly label: string;
	/** Whether the machine and the folder are chosen: without them no loop runs. */
	readonly located: boolean;
	readonly may: MaySwitch | undefined;
};

export function Loops({
	loops,
	runs,
	...reader
}: Reader & { readonly loops: readonly Loop[]; readonly runs: readonly LoopRun[] }) {
	return (
		<Stack align="stretch" gap="large">
			{loops.map((loop) => (
				<LoopSection key={loop.loop} loop={loop} runs={runs.filter((run) => run.loop === loop.loop)} {...reader} />
			))}
		</Stack>
	);
}

function LoopSection({
	loop,
	runs,
	label,
	located,
	may,
}: Reader & { readonly loop: Loop; readonly runs: readonly LoopRun[] }) {
	const { t, locale } = useMessages(messages);
	const name = useLoopName(loop.loop);
	return (
		<section aria-label={name} className={`${look.card} ${styles.loop}`} data-factory-loop={loop.loop}>
			<RowList>
				{may === undefined ? (
					<ValueRow
						description={<LoopLine label={label} loop={loop.loop} />}
						label={name}
						value={t(loop.on ? "on" : "off")}
					/>
				) : (
					<OnSwitch
						line={<LoopLine label={label} loop={loop.loop} />}
						may={may}
						name={name}
						on={loop.on}
						turn={(on, ctx) => may.switchLoop({ loop: loop.loop, on }, ctx)}
					/>
				)}
			</RowList>
			<div className={styles.facts}>
				<Text className={styles.quiet}>{t("every", lengthInWords(loop.everyMinutes, locale))}</Text>
				<Runs mayRun={may !== undefined} runs={runs} />
				{may === undefined || runs.length === 0 ? null : (
					<RunNow located={located} loop={loop} may={may} name={name} running={runs.some((run) => run.running)} />
				)}
			</div>
		</section>
	);
}

/** A loop's name in words; one this version doesn't know keeps its id. */
export function useLoopName(loop: string): string {
	const { t } = useMessages(messages);
	const name = loopName(loop);
	return name === undefined ? loop : t(name);
}

/** What a loop does, in one sentence. */
function LoopLine({ loop, label }: { readonly loop: string; readonly label: string }) {
	const { t } = useMessages(messages);
	switch (loop) {
		case "code":
			return t("loopCodeLine", label);
		case "review":
			return t("loopReviewLine");
		case "ship":
			return t("loopShipLine", label);
		default:
			return null;
	}
}

/** How the loop went in each repository; of many, those that failed, and the rest behind a press. */
function Runs({ runs, mayRun }: { readonly runs: readonly LoopRun[]; readonly mayRun: boolean }) {
	const { t } = useMessages(messages);
	const named = runs.length > 1;
	const list = (shown: readonly LoopRun[]) =>
		shown.map((run) => <Run key={run.repository} mayRun={mayRun} named={named} run={run} />);
	if (runs.length <= UNFOLDED) return list(runs);
	const failed = runs.filter((run) => run.failure !== null);
	const rest = runs.filter((run) => run.failure === null);
	return (
		<>
			{failed.length === 0 ? null : <Text>{t("someFailed", failed.length, runs.length)}</Text>}
			{list(failed)}
			{rest.length === 0 ? null : <Fold title={t("showRepositories", rest.length)}>{list(rest)}</Fold>}
		</>
	);
}

function Run({ run, named, mayRun }: { readonly run: LoopRun; readonly named: boolean; readonly mayRun: boolean }) {
	const { t, locale } = useMessages(messages);
	return (
		<div className={styles.run} data-factory-run={run.repository}>
			{named ? <Text className={styles.title}>{run.repository}</Text> : null}
			<RunTimes
				atWork={t("lookingNow")}
				lastRunAt={run.lastRunAt}
				locale={locale}
				nextRunAt={run.nextRunAt}
				off={t(mayRun ? "noNextRun" : "noNextRunReader")}
				running={run.running}
				t={t}
			/>
			<Outcome mayRun={mayRun} run={run} />
		</div>
	);
}

/** What the last run did, or why it failed and what to do. */
function Outcome({ run, mayRun }: { readonly run: LoopRun; readonly mayRun: boolean }) {
	const { t } = useMessages(messages);
	const { failure, did, lastRunAt } = run;
	if (failure !== null)
		return (
			<Told semantic="negative">
				<About repository={run.repository} text={failure.text} />{" "}
				<WhatNext failure={failure} fix={mayRun ? t("fixThenRun") : undefined} />
			</Told>
		);
	if (lastRunAt === null) return null;
	if (did.length === 0) return <Text>{t("didNothing")}</Text>;
	return (
		<ul className={styles.did}>
			{did.map((sentence, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: sentences of one run, never moved; two may read the same
				<li key={index}>{sentence}</li>
			))}
		</ul>
	);
}

function RunNow({
	loop,
	name,
	located,
	running,
	may,
}: {
	readonly loop: Loop;
	readonly name: string;
	readonly located: boolean;
	readonly running: boolean;
	readonly may: MaySwitch;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	return (
		<Stack align="start" gap="xSmall">
			<Button
				aria-label={t("runLoopNow", name)}
				disabled={!located}
				hierarchy="secondary"
				onClick={() => void action.run((ctx) => may.runNow({ loop: loop.loop }, ctx))}
				pending={action.pending || running}
			>
				{t("runNow")}
			</Button>
			<ErrorLine text={action.error} />
		</Stack>
	);
}
