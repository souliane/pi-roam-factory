// "How it works": the ways of a piece of work as steps to press, each showing what can happen there. As a page, and
// for one line of the Board in its sheet (`steps-sheet.tsx`), at the step it is at and with the rows it took marked.

import { Button, Chip, Heading, Stack, Text } from "@earendil-works/elanor-react";
import { ArrowBackIcon, ExpandLessIcon, ExpandMoreIcon, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { WorkState } from "./contract.ts";
import type { FlowRow } from "./engine/flow.generated.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { STEP_WORDS } from "./names.ts";
import styles from "./pages.module.css";
import type { TakenStep } from "./step-history.ts";
import { becauseOf } from "./taken-words.ts";
import { STATE_TONES } from "./tones.ts";
import { rowsAt, stepsOf, WAYS, type Way } from "./way.ts";

const TITLES = { work: "howWork", here: "howUnsent", pull: "howPull" } as const satisfies Record<Way, string>;

/** The page, with the way back. */
export function HowPage({ onBack }: { readonly onBack: () => void }) {
	const { t } = useMessages(messages);
	return (
		<Stack align="stretch" gap="large">
			<Stack align="start">
				<Button hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={onBack}>
					{t("howBack")}
				</Button>
			</Stack>
			<Heading level={1} size={4}>
				{t("how")}
			</Heading>
			<Text>{t("howLine")}</Text>
			{WAYS.map((way) => (
				<WaySteps key={way} way={way} />
			))}
		</Stack>
	);
}

/** One way: its steps in order, then what comes only when something is in the way, then the other ends. */
export function WaySteps({
	way,
	here,
	taken = [],
}: {
	readonly way: Way;
	/** The step of the piece of work looked at. */
	readonly here?: WorkState;
	/** The steps it took so far. */
	readonly taken?: readonly TakenStep[];
}) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(here);
	const { straight, aside, ends } = stepsOf(way);
	const list = (states: readonly WorkState[], ordered: boolean) => {
		const List = ordered ? "ol" : "ul";
		return (
			<List className={styles.steps}>
				{states.map((state) => (
					<Step
						here={state === here}
						key={state}
						onPress={() => setOpen(state === open ? undefined : state)}
						open={state === open}
						state={state}
						taken={taken}
						way={way}
					/>
				))}
			</List>
		);
	};
	return (
		<section aria-label={t(TITLES[way])} data-factory-way={way}>
			<Heading level={2} size={6}>
				<span className={look.name}>{t(TITLES[way])}</span>
			</Heading>
			{list(straight, true)}
			<Heading className={styles.aside} level={3} size={6}>
				<span className={look.name}>{t("howAside")}</span>
			</Heading>
			{list(aside, false)}
			<Heading className={styles.aside} level={3} size={6}>
				<span className={look.name}>{t("howEnds")}</span>
			</Heading>
			{list(ends, false)}
		</section>
	);
}

function Step({
	way,
	state,
	here,
	open,
	onPress,
	taken,
}: {
	readonly taken: readonly TakenStep[];
	readonly way: Way;
	readonly state: WorkState;
	/** Whether the piece of work looked at is at this step. */
	readonly here: boolean;
	readonly open: boolean;
	readonly onPress: () => void;
}) {
	const { t } = useMessages(messages);
	const { name, line } = STEP_WORDS[state];
	return (
		<li
			className={`${look.card} ${look.station} ${styles.step}`}
			data-tone={STATE_TONES[state]}
			data-here={here ? "" : undefined}
			data-factory-step={state}
		>
			<button aria-expanded={open} className={styles.stepHead} onClick={onPress} type="button">
				<span className={styles.stepWords}>
					<span className={styles.title}>
						{t(name)}{" "}
						{here ? (
							<Chip.Root density="compact" variant="soft">
								<Chip.Label>{t("howHere")}</Chip.Label>
							</Chip.Root>
						) : null}
					</span>
					<Text className={styles.quiet} render={<span />}>
						{t(line)}
					</Text>
				</span>
				{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
			</button>
			{open ? <WhatHappens rows={rowsAt(way, state)} taken={taken.filter(({ from }) => from === state)} /> : null}
		</li>
	);
}

/** The table's rows from one step, in its own words; those that were taken say so. */
function WhatHappens({ rows, taken }: { readonly rows: readonly FlowRow[]; readonly taken: readonly TakenStep[] }) {
	const { t } = useMessages(messages);
	if (rows.length === 0) return <Text className={styles.happens}>{t("howEnd")}</Text>;
	return (
		<div className={styles.happens}>
			<ul className={styles.rows}>
				{rows.map((row) => (
					<Happens
						key={`${row.when} ${row.only} ${row.to}`}
						row={row}
						taken={taken.some((step) => isOf(step, row))}
					/>
				))}
			</ul>
			{rows.length === 1 ? null : <Text className={styles.quiet}>{t("howFirst")}</Text>}
		</div>
	);
}

function Happens({ row: { when, only, to, and }, taken }: { readonly row: FlowRow; readonly taken: boolean }) {
	const { t } = useMessages(messages);
	return (
		<li data-taken={taken ? "" : undefined}>
			{t(
				"howLeads",
				becauseOf({ when, only }, (begun, more) => t("howAnd", begun, more)),
			)}{" "}
			<b>{t(STEP_WORDS[to].name)}</b>{" "}
			{and.length === 0 ? null : <span className={styles.quiet}>{t("howDoes", and.join(", "))}</span>}{" "}
			{taken ? (
				<Chip.Root density="compact" variant="soft">
					<Chip.Label>{t("howTaken")}</Chip.Label>
				</Chip.Root>
			) : null}
		</li>
	);
}

/** Whether `step` was taken by `row` of the table. */
function isOf(step: TakenStep, row: FlowRow): boolean {
	return step.to === row.to && step.when === row.when && step.only === row.only;
}
