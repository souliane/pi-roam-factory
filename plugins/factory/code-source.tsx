// "As code": the repository that holds this factory's code, how the last look at it went, what it changed here, and
// what was changed here only, with a way to propose that.

import { Button, Link, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, RowHeading, RowList, useAction, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { useNow } from "../shared/now.ts";
import { SavedField } from "../shared/saved-field.tsx";
import type { MayConfigure } from "./access.ts";
import { agoIn } from "./ago.ts";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import type { Change } from "./code-change.ts";
import { unsaid } from "./code-origin.ts";
import { codeIn } from "./code-stored.ts";
import type { CodeSource } from "./code-sync.ts";
import { hiddenIn, toPropose } from "./code-three.ts";
import { changeWords } from "./code-words.ts";
import { messages } from "./messages.ts";
import { repositoryName } from "./repository-name.ts";
import { Told } from "./setup-notices.tsx";
import { webAddress } from "./web-address.ts";

type Props = {
	readonly source: CodeSource | null;
	readonly now: Now;
	readonly may: MayConfigure | undefined;
};

export function AsCode({ source, now, may }: Props) {
	const { t } = useMessages(messages);
	const name = source?.repository ?? "";
	return (
		<section aria-label={t("code")} data-factory-code="">
			<RowHeading>{t("code")}</RowHeading>
			<RowList>
				{may === undefined ? (
					<ValueRow
						description={t("codeRepositoryLine")}
						label={t("codeRepository")}
						value={name === "" ? t("codeNone") : name}
					/>
				) : (
					<SavedField
						description={t("codeRepositoryLine")}
						isWide
						label={t("codeRepository")}
						owner={may}
						problem={(text) =>
							text === "" || repositoryName(text) !== undefined ? undefined : t("repositoryInvalid")
						}
						save={(text, ctx) => may.followCode({ repository: repositoryName(text) ?? null }, ctx)}
						value={name}
					/>
				)}
			</RowList>
			{source === null ? null : <Source may={may} now={now} source={source} />}
		</section>
	);
}

function Source({ source, now, may }: Props & { readonly source: CodeSource }) {
	const { t } = useMessages(messages);
	const { failure, problems, took, there, commit, looking, proposed } = source;
	const isEmpty = there === "" && commit !== null && problems.length === 0;
	return (
		<Stack align="stretch" className={styles.source} gap="small">
			<Looked source={source} />
			{failure === null ? null : <Told semantic="negative">{failure.text}</Told>}
			<Lines lines={problems} title={t("codeWrong")} />
			{isEmpty && !looking && proposed === null ? <Told semantic="information">{t("codeEmpty")}</Told> : null}
			<Lines lines={took} title={t("codeTook")} />
			<ChangedHere isEmpty={isEmpty} may={may} now={now} source={source} />
		</Stack>
	);
}

/** When it was looked at, and the commit it was at then. */
function Looked({ source: { looking, lookedAt, commit } }: { readonly source: CodeSource }) {
	const texts = useMessages(messages);
	const { t } = texts;
	const now = useNow();
	const looked = lookedAt === null ? t("codeLookedNever") : t("codeLooked", agoIn(lookedAt, now, texts));
	const status = looking ? t("codeLooking") : looked;
	return (
		<div className={styles.head}>
			<Text className={styles.quiet} role="status">
				{status}
			</Text>
			{commit === null ? null : <OnGitHub label={t("codeAtCommit")} url={commit.url} />}
		</div>
	);
}

function OnGitHub({ label, url }: { readonly label: string; readonly url: string }) {
	const href = webAddress(url);
	return href === undefined ? null : (
		<Link href={href} rel="noopener noreferrer" target="_blank">
			{label}
		</Link>
	);
}

function Lines({ title, lines }: { readonly title: string; readonly lines: readonly string[] }) {
	return lines.length === 0 ? null : (
		<div>
			<Text className={styles.what}>{title}</Text>
			<ul className={styles.changes}>
				{lines.map((line) => (
					<li className={styles.quiet} key={line}>
						{line}
					</li>
				))}
			</ul>
		</div>
	);
}

const NOTHING = { whats: [], others: [], hidden: [] };

/** What differs here from the repository, in words. */
function useDifferences({ there, said, owed, isPublic }: CodeSource, now: Now) {
	const texts = useMessages(messages);
	return useMemo(() => {
		const [code, here] = [codeIn(there), codeOf(now)];
		if (code === null) return NOTHING;
		const inWords = (changes: readonly Change[]) => changes.map((change) => changeWords(change, texts).what);
		const nobodyReads = hiddenIn(isPublic, now.repositories);
		const { changes, hidden } = toPropose({ said: codeIn(said), owed }, code, here, nobodyReads);
		return { whats: inWords(changes), others: inWords(unsaid(here, code)), hidden };
	}, [there, said, owed, isPublic, now, texts]);
}

/** What was changed here only, and the acts. */
function ChangedHere({
	source,
	now,
	may,
	isEmpty,
}: Props & { readonly source: CodeSource; readonly isEmpty: boolean }) {
	const { t } = useMessages(messages);
	const { asking, cannot, problems, proposed } = source;
	const { whats, others, hidden } = useDifferences(source, now);
	const mayPropose = proposed === null && problems.length === 0 && (whats.length > 0 || isEmpty);
	return (
		<>
			{asking === 0 ? null : <Told semantic="information">{t("codeAsking", asking)}</Told>}
			<Lines lines={cannot} title={t("fileNotTaken")} />
			<Lines lines={whats} title={t("codeHere", whats.length)} />
			{proposed === null && whats.length > 0 ? (
				<Text className={styles.quiet}>{t("codeHereLine", whats.length)}</Text>
			) : null}
			<Lines lines={hidden} title={t("codeNotPublic")} />
			<Lines lines={others} title={t("codeUnsaid")} />
			{proposed === null ? null : (
				<div className={styles.head}>
					<Text className={styles.quiet}>{t("codeWaits")}</Text>
					<OnGitHub label={t("codeProposed")} url={proposed} />
				</div>
			)}
			{may === undefined ? null : <Acts canPropose={mayPropose} may={may} source={source} />}
		</>
	);
}

function Acts({
	source: { looking, proposing },
	canPropose,
	may,
}: {
	readonly source: CodeSource;
	readonly canPropose: boolean;
	readonly may: MayConfigure;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	return (
		<>
			<Stack direction="row" gap="small" wrap="wrap">
				<Button
					hierarchy="secondary"
					onClick={() => void action.run((ctx) => may.lookAtCode(ctx))}
					pending={action.pending || looking}
				>
					{t("codeLook")}
				</Button>
				{canPropose ? (
					<Button
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => may.proposeCode(ctx))}
						pending={action.pending || proposing}
					>
						{t(proposing ? "codeProposing" : "codePropose")}
					</Button>
				) : null}
			</Stack>
			<ErrorLine text={action.error} />
		</>
	);
}
