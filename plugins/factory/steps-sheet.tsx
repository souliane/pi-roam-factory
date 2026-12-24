// The steps of one line of the Board, for its sheet: what happened to it so far, and its way at the step it is at.

import { Heading, Link, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useNow } from "../shared/now.ts";
import { inWords } from "../shared/when.ts";
import { IN_CODING } from "./app-links.ts";
import type { WorkItem } from "./contract.ts";
import { useFactoryAt } from "./factory-at.ts";
import { apart, STEP_OF, setsOf } from "./given-skills.ts";
import { WaySteps } from "./how-it-works.tsx";
import { messages } from "./messages.ts";
import { STEP_WORDS } from "./names.ts";
import styles from "./pages.module.css";
import { SessionLink } from "./session-way.tsx";
import { type GivenTo, StepHistory, type TakenStep } from "./step-history.ts";
import { type StepTexts, takenWords } from "./taken-words.ts";
import { wayOf } from "./way.ts";

const READ = ["steps", "given"] as const;

const NOTHING = { steps: [], given: [] } as const;
const SHORT = 7;

/** Holds the line's history while it is looked at. */
export function LineSteps({ item }: { readonly item: WorkItem }) {
	const { repository, key, title, state } = item;
	const hold = useHeld(StepHistory, { ...useFactoryAt(), repository, key }, READ);
	const { steps: taken, given } = hold.kind === "ready" ? hold.held.data : NOTHING;
	return (
		<Stack align="stretch" gap="large">
			<Text>{title}</Text>
			{hold.kind === "failed" ? <ErrorLine text={hold.error} /> : null}
			{taken.length > 0 ? <History taken={taken} /> : null}
			{hold.kind === "ready" && taken.length === 0 ? <Since since={item.since} /> : null}
			{given.length === 0 ? null : <GivenSkills given={given} />}
			<WaySteps here={state} taken={taken} way={wayOf(item)} />
		</Stack>
	);
}

/** Since when it is where it is: all there is to say of a line that took no step yet, or none that was written down. */
function Since({ since }: { readonly since: WorkItem["since"] }) {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	return <Text className={styles.quiet}>{t("historySince", inWords(since, now, locale))}</Text>;
}

/** Every step so far, the newest first: when, where to, why and by whom. */
function History({ taken }: { readonly taken: readonly TakenStep[] }) {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	const texts: StepTexts = {
		word: t,
		and: (begun, more) => t("howAnd", begun, more),
		why: (why, who) => t("historyWhy", why, who),
	};
	const words = taken.map((each) => ({ ...each, ...takenWords(each, texts) }));
	return (
		<section aria-label={t("historyTitle")} data-factory-history="">
			<Heading level={2} size={6}>
				{t("historyTitle")}
			</Heading>
			<ol className={styles.lines}>
				{words.toReversed().map(({ at, order, session, step, why, words: own, found }) => (
					<li className={styles.line} key={`${at} ${order}`}>
						<Text className={styles.title}>{t("historyStep", inWords(at, now, locale), step)}</Text>
						<Text className={styles.quiet}>
							{why}{" "}
							{session === null ? null : (
								<SessionLink session={session} to={IN_CODING}>
									{t("historySession")}
								</SessionLink>
							)}
						</Text>
						{own === "" ? null : <blockquote className={styles.own}>{own}</blockquote>}
						{found.map((each) => (
							<blockquote className={styles.own} key={each}>
								{each}
							</blockquote>
						))}
					</li>
				))}
			</ol>
		</section>
	);
}

/** Which skills each agent had, the newest first, with the very commit they were read from. */
function GivenSkills({ given }: { readonly given: readonly GivenTo[] }) {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	const list = new Intl.ListFormat(locale);
	const named = (skills: GivenTo["skills"]) => list.format(skills.map(({ name }) => name));
	return (
		<section aria-label={t("givenTitle")} data-factory-given="">
			<Heading level={2} size={6}>
				{t("givenTitle")}
			</Heading>
			<ol className={styles.lines}>
				{given.toReversed().map(({ run, task, at, skills }) => {
					const { read, offered } = apart(skills);
					return (
						<li className={styles.line} key={run}>
							<Text className={styles.title}>
								{t("historyStep", inWords(at, now, locale), t(STEP_WORDS[STEP_OF[task]].name))}
							</Text>
							{read.length === 0 ? null : <Text>{t("givenRead", named([...read]))}</Text>}
							{offered.length === 0 ? null : (
								<Text className={styles.quiet}>{t("givenOffered", named([...offered]))}</Text>
							)}
							{setsOf(skills).map(({ set, commit }) => (
								<Link
									href={`https://github.com/${set}/tree/${commit}`}
									key={`${set} ${commit}`}
									rel="noopener noreferrer"
									target="_blank"
								>
									{t("givenSet", set, commit.slice(0, SHORT))}
								</Link>
							))}
						</li>
					);
				})}
			</ol>
		</section>
	);
}
