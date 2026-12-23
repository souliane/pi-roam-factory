// The score card: a few figures of this month beside the one before, each with what it means.

import { Button, Heading, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ArrowBackIcon, ErrorLine, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { dollars, monthName, percentOf, roughLength } from "./amounts.ts";
import type { FactoryId } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { type Month, type Score, ScoreCard, type Share } from "./score.ts";

const READ = ["score"] as const;

type Props = { readonly workspace: WorkspaceId; readonly thing: FactoryId; readonly onBack: () => void };

/** The page, with the way back. */
export function ScorePage({ workspace, thing, onBack }: Props) {
	const { t } = useSay();
	const hold = useHeld(ScoreCard, { workspace, thing }, READ);
	return (
		<Stack align="stretch" gap="large">
			<Stack align="start">
				<Button hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={onBack}>
					{t("howBack")}
				</Button>
			</Stack>
			<Heading level={1} size={4}>
				{t("score")}
			</Heading>
			<Text>{t("scoreLine")}</Text>
			{hold.kind === "failed" ? <ErrorLine text={hold.error} /> : null}
			{hold.kind === "ready" ? <Card {...hold.held.data.score} /> : null}
		</Stack>
	);
}

type Say = ReturnType<typeof useSay>["t"];

function useSay() {
	return useMessages(messages);
}

/** The figures in their order: the name, what it means, and one month's value in words. */
const FIGURES = [
	{ name: "scoreMerged", line: "scoreMergedLine", of: (_t: Say, { merged }: Month) => String(merged) },
	{ name: "scoreTime", line: "scoreTimeLine", of: timeOf },
	{
		name: "scorePassed",
		line: "scorePassedLine",
		of: (t: Say, month: Month, locale?: string) => shareOf(t, month.firstPassed, locale),
	},
	{
		name: "scoreIdle",
		line: "scoreIdleLine",
		of: (t: Say, month: Month, locale?: string) => shareOf(t, month.idleRounds, locale),
	},
	{
		name: "scoreBack",
		line: "scoreBackLine",
		of: (t: Say, month: Month, locale?: string) => shareOf(t, month.cameBack, locale),
	},
	{ name: "scoreCost", line: "scoreCostLine", of: costOf },
] as const;

function Card({ now, before }: Score) {
	const { t, locale } = useSay();
	return (
		<dl className={styles.figures}>
			{FIGURES.map(({ name, line, of }) => (
				<div className={styles.figure} data-factory-figure={name} key={name}>
					<dt className={styles.quiet}>{t(name)}</dt>
					<dd className={styles.value}>{t("scoreMonth", monthName(now.month, locale), of(t, now, locale))}</dd>
					<dd className={styles.quiet}>
						{t("scoreMonth", monthName(before.month, locale), of(t, before, locale))}
					</dd>
					<dd className={styles.quiet}>{t(line)}</dd>
				</div>
			))}
		</dl>
	);
}

/** How long it took; for how many that is known, where not for all. */
function timeOf(t: Say, { minutes, timed, merged }: Month, locale?: string): string {
	if (merged === 0) return t("scoreNone");
	if (minutes === null) return t("scoreUnknown");
	return measured(t, roughLength(minutes, locale), timed, merged);
}

function costOf(t: Say, { cost, priced, merged }: Month, locale?: string): string {
	if (merged === 0) return t("scoreNone");
	if (cost === null) return t("scoreUnknown");
	return measured(t, dollars(cost, locale), priced, merged);
}

function measured(t: Say, figure: string, known: number, of: number): string {
	return known === of ? figure : t("scoreMeasured", figure, known, of);
}

function shareOf(t: Say, { hits, of }: Share, locale?: string): string {
	if (of === 0) return t("scoreNone");
	const percent = percentOf(hits, of, locale);
	return percent === undefined ? t("scoreShare", hits, of) : t("scoreShareWith", hits, of, percent);
}
