// What stands in the factory's way: a missing folder, no repository, a repository whose check failed or warns, a loop that
// failed. Each in plain words with what to do; the warnings behind one line.

import { Link, Notice, Stack } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";
import { useNow } from "../shared/now.ts";
import { clockInWords } from "../shared/when.ts";
import { withoutIds } from "../shared/without-ids.ts";
import type { MayConfigure, MaySwitch } from "./access.ts";
import type { Failure, LoopRun, Pause, Repository, Warning } from "./contract.ts";
import { ASKS_FOR_A_PAUSE } from "./engine/trouble.ts";
import { messages } from "./messages.ts";
import { loopName } from "./names.ts";
import styles from "./pages.module.css";
import { webAddress } from "./web-address.ts";

export function SetupNotices({
	repositories,
	runs,
	located,
	settingsHref,
	may,
}: {
	readonly repositories: readonly Repository[];
	/** The loops' runs whose failures show here; none where the page shows them itself. */
	readonly runs: readonly LoopRun[];
	/** Whether the machine and the folder are chosen. */
	readonly located: boolean;
	/** Where the settings are, for a reader who may change them. */
	readonly settingsHref: string | undefined;
	readonly may: MaySwitch | undefined;
}) {
	const { t } = useMessages(messages);
	const settings = settingsHref === undefined ? null : <Link href={settingsHref}>{t("openSettings")}</Link>;
	if (!located)
		return (
			<Told semantic="warning">
				{t("noFolder")} {settings}
			</Told>
		);
	if (repositories.length === 0)
		return (
			<Told semantic="information">
				{t("noRepositories")} {settings}
			</Told>
		);
	const warned = repositories.filter(({ warnings }) => warnings.length > 0);
	const machine = repositories.find((each) => each.machine !== null)?.machine ?? null;
	return (
		<Stack align="stretch" gap="xSmall">
			{repositories
				.filter(({ failure, checking }) => failure !== null && !checking)
				.map((repository) => (
					<CheckFailure key={repository.repository} may={may} repository={repository} />
				))}
			{failuresByReason(runs).map((failed) => (
				<LoopFailure key={failed.failure.text} {...failed} />
			))}
			{machine === null ? null : <MachineNotice machine={machine} />}
			{warned.length === 0 ? null : <FoldedWarnings repositories={warned} />}
		</Stack>
	);
}

/** What the agents may do on their machine besides their work, once for all repositories; what exactly opens below. */
function MachineNotice({ machine: { text, details } }: { readonly machine: NonNullable<Repository["machine"]> }) {
	return (
		<Notice.Root data-factory-notice="machine" live={false} semantic="warning">
			<Notice.Icon />
			<Notice.Trigger>{text}</Notice.Trigger>
			<Notice.Detail>
				{details.map((each) => (
					<p className={styles.warning} key={each}>
						{each}
					</p>
				))}
			</Notice.Detail>
		</Notice.Root>
	);
}

/** Every warning behind one line: they matter, and they can wait. */
function FoldedWarnings({ repositories }: { readonly repositories: readonly Repository[] }) {
	const { t } = useMessages(messages);
	const said = warningsByText(repositories);
	return (
		<Notice.Root data-factory-notice="warning" live={false} semantic="warning">
			<Notice.Icon />
			<Notice.Trigger>{t("warnings", said.length)}</Notice.Trigger>
			<Notice.Detail>
				<Stack align="stretch" gap="xSmall">
					{said.map(({ warning: { text, url }, about }) => (
						<p className={styles.warning} key={text}>
							{about === undefined ? withoutIds(text) : <About repository={about} text={text} />}{" "}
							<OnGitHub url={url} />
						</p>
					))}
				</Stack>
			</Notice.Detail>
		</Notice.Root>
	);
}

type Said = { readonly warning: Warning; readonly about: string | undefined };

/** Each warning once: one that several repositories have is about none of them. */
function warningsByText(repositories: readonly Repository[]): readonly Said[] {
	const said = new Map<string, Said>();
	for (const { repository, warnings } of repositories)
		for (const warning of warnings)
			said.set(warning.text, { warning, about: said.has(warning.text) ? undefined : repository });
	return [...said.values()];
}

/** What a person should look at in one repository, each with its link. */
export function Warnings({ repository }: { readonly repository: Repository }) {
	return repository.warnings.map((warning) => (
		<WarningNotice key={warning.text} repository={repository.repository} warning={warning} />
	));
}

function WarningNotice({ repository, warning }: { readonly repository: string; readonly warning: Warning }) {
	return (
		<Told semantic="warning">
			<About repository={repository} text={warning.text} /> <OnGitHub url={warning.url} />
		</Told>
	);
}

/** A sentence about a repository, with its name in front unless the sentence says it. */
export function About({ repository, text }: { readonly repository: string; readonly text: string }) {
	const { t } = useMessages(messages);
	const said = withoutIds(text);
	return said.includes(repository) ? said : t("of", repository, said);
}

/** What follows a failure: the factory tries again, or `fix`, what the reader does. Nothing where the failure says it. */
export function WhatNext({ failure, fix }: { readonly failure: Failure; readonly fix?: string | undefined }) {
	const { t } = useMessages(messages);
	if (failure.text === ASKS_FOR_A_PAUSE) return null;
	return failure.retry ? t("triesAgain") : fix;
}

function OnGitHub({ url }: { readonly url: string | undefined }) {
	const { t } = useMessages(messages);
	const href = webAddress(url);
	return href === undefined ? null : (
		<Link href={href} rel="noopener noreferrer" target="_blank">
			{t("openOnGitHub")}
		</Link>
	);
}

/** Why a repository's check failed, with the way to check it again. */
export function CheckFailure({
	repository,
	may,
}: {
	readonly repository: Repository;
	readonly may: MaySwitch | MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const { failure } = repository;
	if (failure === null) return null;
	return (
		<>
			<Told
				action={
					may === undefined ? undefined : (
						<Notice.Action
							aria-label={t("of", t("checkAgain"), repository.repository)}
							disabled={action.pending}
							onClick={() =>
								void action.run((ctx) => may.checkRepository({ repository: repository.repository }, ctx))
							}
						>
							{t("checkAgain")}
						</Notice.Action>
					)
				}
				semantic="negative"
			>
				<About repository={repository.repository} text={failure.text} />{" "}
				<WhatNext failure={failure} fix={may === undefined ? undefined : t("fixThenCheck")} />
			</Told>
			<ErrorLine text={action.error} />
		</>
	);
}

type Failed = { readonly failure: Failure; readonly runs: readonly LoopRun[] };

/** The failed runs, those with the same reason together: a machine that is away is said once. */
function failuresByReason(runs: readonly LoopRun[]): readonly Failed[] {
	const reasons = new Map<string, { failure: Failure; runs: LoopRun[] }>();
	for (const run of runs) {
		if (run.failure === null) continue;
		const known = reasons.get(run.failure.text);
		if (known === undefined) reasons.set(run.failure.text, { failure: run.failure, runs: [run] });
		else known.runs.push(run);
	}
	return [...reasons.values()];
}

function LoopFailure({ failure, runs }: Failed) {
	const { t } = useMessages(messages);
	const loops = [...new Set(runs.map(({ loop }) => loop))].map((loop) => {
		const name = loopName(loop);
		return name === undefined ? loop : t(name);
	});
	const repositories = [...new Set(runs.map(({ repository }) => repository))];
	const [only] = repositories;
	return (
		<Told semantic="negative">
			{t("of", loops.join(", "), "")}
			{repositories.length === 1 && only !== undefined ? (
				<About repository={only} text={failure.text} />
			) : (
				withoutIds(failure.text)
			)}{" "}
			<WhatNext failure={failure} />
		</Told>
	);
}

/** Why the whole factory stands still, and when it goes on by itself. */
export function PauseNotice({ pause: { text, until } }: { readonly pause: Pause }) {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	return (
		<Told semantic="information">
			{until === null || until <= now ? text : t("goesOn", text, clockInWords(until, now, locale))}
		</Told>
	);
}

/** One notice: its words, and an act at its end when there is one. */
export function Told({
	semantic,
	children,
	action,
}: {
	readonly semantic: "information" | "warning" | "negative";
	readonly children: ReactNode;
	readonly action?: ReactNode;
}) {
	return (
		<Notice.Root data-factory-notice={semantic} live={false} semantic={semantic}>
			<Notice.Icon />
			<Notice.Title>{children}</Notice.Title>
			{action === undefined ? null : <Notice.Actions>{action}</Notice.Actions>}
		</Notice.Root>
	);
}
