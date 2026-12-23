// The settings of a factory that was in this folder before: said once, taken over with a look at each of them, or left.

import { Button, Link, Stack, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages, useSheet, useWatch } from "@earendil-works/pi-roam/v1/web";
import type { LoopsHere } from "../loops/contract.ts";
import { useNow } from "../shared/now.ts";
import type { MayConfigure } from "./access.ts";
import { agoIn } from "./ago.ts";
import { codeOf, type Now } from "./code.ts";
import { difference } from "./code-difference.ts";
import { ImportSheet } from "./code-import-sheet.tsx";
import { codeIn } from "./code-stored.ts";
import { messages } from "./messages.ts";
import { Told } from "./setup-notices.tsx";

const SHEET = "from-before";

/** Says on the Board that there are some, for who may take them. */
export function BeforeNotice({ may, settingsHref }: { readonly may: MayConfigure; readonly settingsHref: string }) {
	const { t } = useMessages(messages);
	return (useWatch(may.before) ?? null) === null ? null : (
		<Told semantic="information">
			{t("beforeOnBoard")} <Link href={settingsHref}>{t("openSettings")}</Link>
		</Told>
	);
}

export function FromBefore({
	now,
	own,
	workspace,
	may,
}: {
	readonly now: Now;
	readonly own: LoopsHere;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
}) {
	const texts = useMessages(messages);
	const { t } = texts;
	const sheet = useSheet();
	const action = useAction(may);
	const time = useNow();
	const before = useWatch(may.before) ?? null;
	const code = codeIn(before?.code ?? "");
	if (before === null || code === null || difference(codeOf(now), code).length === 0) return null;
	const leave = () => action.run((ctx) => may.leaveBefore(ctx));
	return (
		<section aria-label={t("before")} data-factory-before="">
			<Told semantic="information">
				<Stack align="stretch" gap="small">
					<Text>{t("beforeLine", agoIn(before.at, time, texts))}</Text>
					<Stack direction="row" gap="small" wrap="wrap">
						<Button onClick={() => sheet.open(SHEET)}>{t("beforeTake")}</Button>
						<Button hierarchy="secondary" onClick={() => void leave()} pending={action.pending}>
							{t("beforeLeave")}
						</Button>
					</Stack>
				</Stack>
			</Told>
			<ErrorLine text={action.error} />
			{sheet.isOpen(SHEET) ? (
				<ImportSheet
					may={may}
					now={now}
					onClose={sheet.close}
					onMade={() => {
						sheet.close();
						void leave();
					}}
					own={own}
					read={{ code, problems: [] }}
					workspace={workspace}
				/>
			) : null}
		</section>
	);
}
