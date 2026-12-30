// One loop of a person's own: its switch, when it runs, its last and next run, what it handed in, and Run now, Change
// and Delete.

import { Button, Link, Notice, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ConfirmPopover,
	ErrorLine,
	RowList,
	useAction,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useNow } from "../shared/now.ts";
import { OnSwitch } from "../shared/on-switch.tsx";
import styles from "../shared/page.module.css";
import { RunTimes } from "../shared/run-times.tsx";
import { inWords } from "../shared/when.ts";
import { withoutIds } from "../shared/without-ids.ts";
import type { MayConfigure, MaySwitch } from "./access.ts";
import { IN_CODING } from "./coding-link.ts";
import type { Loop } from "./contract.ts";
import { messages } from "./messages.ts";
import { newerOf } from "./newer.ts";
import { ReachNote } from "./reach-note.tsx";
import { WhenWords } from "./when-words.tsx";

/** Where the loops show, and what their reader may do. */
export type Reader = {
	readonly workspace: WorkspaceId;
	readonly may: MaySwitch | undefined;
	readonly mayConfigure: MayConfigure | undefined;
};

export function LoopSection({
	loop,
	workspace,
	may,
	mayConfigure,
	unsaved,
	onEdit,
}: Reader & { readonly loop: Loop; readonly unsaved: boolean; readonly onEdit: () => void }) {
	const { t, locale } = useMessages(messages);
	const { name, running, waits, lastRunAt, nextRunAt, failure } = loop;
	const says = newerOf(loop.instruction)?.says;
	return (
		<section aria-label={name} data-loop={loop.loop}>
			<RowList>
				{may === undefined ? (
					<ValueRow description={<WhenWords when={loop.when} />} label={name} value={t(loop.on ? "on" : "off")} />
				) : (
					<OnSwitch
						line={<WhenWords when={loop.when} />}
						may={may}
						name={name}
						on={loop.on}
						turn={(on, ctx) => may.switchLoop({ loop: loop.loop, on }, ctx)}
					/>
				)}
			</RowList>
			<div className={styles.facts}>
				<RunTimes
					atWork={t(waits ? "waits" : "atWork")}
					lastRunAt={lastRunAt}
					locale={locale}
					nextRunAt={nextRunAt}
					off={t("nextOff")}
					running={running}
					t={t}
				/>
				{loop.on ? <ReachNote location={loop.location} workspace={workspace} /> : null}
				{failure === null ? null : (
					<Notice.Root live={false} semantic="negative">
						<Notice.Icon />
						<Notice.Title>{withoutIds(failure.text)}</Notice.Title>
					</Notice.Root>
				)}
				{says === undefined ? null : <Text className={styles.quiet}>{t(says)}</Text>}
				<Results loop={loop} workspace={workspace} />
				{unsaved ? <Text className={styles.quiet}>{t("unsaved")}</Text> : null}
				<Acts loop={loop} may={may} mayConfigure={mayConfigure} onEdit={onEdit} />
			</div>
		</section>
	);
}

/** What the last runs handed in, the newest first, and the session of the last one. */
function Results({ loop, workspace }: { readonly loop: Loop; readonly workspace: WorkspaceId }) {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	const links = useLinks();
	const { results, session } = loop;
	return (
		<>
			{results.length === 0 ? null : (
				<ul className={styles.did}>
					{results.map(({ at, title, document: kept }) => (
						<li className={styles.head} key={at}>
							{kept === null ? (
								<span>{title || t("nothingNew")}</span>
							) : (
								<Link href={links.href({ kind: "thing", workspace, thing: kept })}>{title}</Link>
							)}
							<Text className={styles.quiet} render={<span />}>
								{inWords(at, now, locale)}
							</Text>
						</li>
					))}
				</ul>
			)}
			{session === null ? null : (
				<div className={styles.links}>
					<Link href={links.href({ kind: "workspace", workspace: session }, IN_CODING)}>
						{t(loop.running ? "sessionNow" : "session")}
					</Link>
				</div>
			)}
		</>
	);
}

function Acts({
	loop,
	may,
	mayConfigure,
	onEdit,
}: Omit<Reader, "workspace"> & { readonly loop: Loop; readonly onEdit: () => void }) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const { name } = loop;
	if (may === undefined) return null;
	return (
		<>
			<Stack direction="row" gap="small" wrap="wrap">
				<Button
					aria-label={t("runLoopNow", name)}
					hierarchy="secondary"
					onClick={() => void action.run((ctx) => may.runLoop({ loop: loop.loop }, ctx))}
					pending={action.pending || loop.running}
				>
					{t("runNow")}
				</Button>
				{mayConfigure === undefined ? null : (
					<>
						<Button aria-label={t("of", t("change"), name)} hierarchy="tertiary" onClick={onEdit}>
							{t("change")}
						</Button>
						<ConfirmPopover
							act={t("delete")}
							onConfirm={async (ctx) => {
								await mayConfigure.removeLoop({ loop: loop.loop }, ctx);
							}}
							text={t("deleteWarning")}
							title={t("deleteQuestion", name)}
							trigger={
								<Button aria-label={t("of", t("delete"), name)} hierarchy="tertiary">
									{t("delete")}
								</Button>
							}
						/>
					</>
				)}
			</Stack>
			<ErrorLine text={action.error} />
		</>
	);
}
