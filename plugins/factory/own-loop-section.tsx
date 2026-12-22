// One loop of a person's own: its switch, when it runs, its last and next run, what it handed in, and Run now, Change
// and Delete.

import { Button, Link, Stack, Text } from "@earendil-works/elanor-react";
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
import type { MayConfigure, MaySwitch } from "./access.ts";
import { IN_CODING } from "./app-links.ts";
import { messages } from "./messages.ts";
import { OnSwitch } from "./on-switch.tsx";
import type { OwnLoop } from "./own-loops.ts";
import styles from "./pages.module.css";
import { RunTimes } from "./run-times.tsx";
import { Told } from "./setup-notices.tsx";
import { inWords, useNow } from "./when.ts";
import { WhenWords } from "./when-words.tsx";
import { withoutIds } from "./without-ids.ts";

/** Where the loops show, and what their reader may do. */
export type Reader = {
	readonly workspace: WorkspaceId;
	readonly may: MaySwitch | undefined;
	readonly mayConfigure: MayConfigure | undefined;
};

export function OwnLoopSection({
	loop,
	workspace,
	may,
	mayConfigure,
	unsaved,
	onEdit,
}: Reader & { readonly loop: OwnLoop; readonly unsaved: boolean; readonly onEdit: () => void }) {
	const { t } = useMessages(messages);
	const { name, running, waits, lastRunAt, nextRunAt, failure } = loop;
	return (
		<section aria-label={name} data-factory-own-loop={loop.loop}>
			<RowList>
				{may === undefined ? (
					<ValueRow description={<WhenWords when={loop.when} />} label={name} value={t(loop.on ? "on" : "off")} />
				) : (
					<OnSwitch
						line={<WhenWords when={loop.when} />}
						may={may}
						name={name}
						on={loop.on}
						turn={(on, ctx) => may.switchOwnLoop({ loop: loop.loop, on }, ctx)}
					/>
				)}
			</RowList>
			<div className={styles.facts}>
				<RunTimes
					atWork={t(waits ? "ownWaits" : "ownRunning")}
					lastRunAt={lastRunAt}
					nextRunAt={nextRunAt}
					off={t("ownNextOff")}
					running={running}
				/>
				{failure === null ? null : <Told semantic="negative">{withoutIds(failure.text)}</Told>}
				<Results loop={loop} workspace={workspace} />
				{unsaved ? <Text className={styles.quiet}>{t("unsaved")}</Text> : null}
				<Acts loop={loop} may={may} mayConfigure={mayConfigure} onEdit={onEdit} />
			</div>
		</section>
	);
}

/** What the last runs handed in, the newest first, and the session of the last one. */
function Results({ loop, workspace }: { readonly loop: OwnLoop; readonly workspace: WorkspaceId }) {
	const { t, locale } = useMessages(messages);
	const now = useNow();
	const links = useLinks();
	const { results, session } = loop;
	return (
		<>
			{results.length === 0 ? null : (
				<ul className={styles.did}>
					{results.map(({ at, title, document }) => (
						<li className={styles.head} key={at}>
							{document === null ? (
								<span>{title === "" ? t("nothingNew") : title}</span>
							) : (
								<Link href={links.href({ kind: "thing", workspace, thing: document })}>{title}</Link>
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
						{t(loop.running ? "ownSessionNow" : "ownSession")}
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
}: Omit<Reader, "workspace"> & { readonly loop: OwnLoop; readonly onEdit: () => void }) {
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
					onClick={() => void action.run((ctx) => may.runOwnLoop({ loop: loop.loop }, ctx))}
					pending={action.pending || loop.running}
				>
					{t("runNow")}
				</Button>
				{mayConfigure === undefined ? null : (
					<>
						<Button aria-label={t("of", t("changeOwnLoop"), name)} hierarchy="tertiary" onClick={onEdit}>
							{t("changeOwnLoop")}
						</Button>
						<ConfirmPopover
							act={t("deleteOwnLoop")}
							onConfirm={async (ctx) => {
								await mayConfigure.removeOwnLoop({ loop: loop.loop }, ctx);
							}}
							text={t("deleteOwnWarning")}
							title={t("deleteOwnQuestion", name)}
							trigger={
								<Button aria-label={t("of", t("deleteOwnLoop"), name)} hierarchy="tertiary">
									{t("deleteOwnLoop")}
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
