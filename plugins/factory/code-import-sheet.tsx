// What files would change, before anything does, and what of them can't be taken.

import { Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { RowHeading, SheetFrame, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import type { LoopsHere } from "../loops/contract.ts";
import page from "../shared/page.module.css";
import type { MayConfigure } from "./access.ts";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import { type Offers, takeable, withFiles } from "./code-apply.ts";
import { CodeChange } from "./code-change.tsx";
import type { Read } from "./code-read.ts";
import { messages } from "./messages.ts";
import { problemWords } from "./problem-words.ts";

export function ImportSheet({
	read,
	now,
	own,
	workspace,
	may,
	onClose,
}: {
	readonly read: Read;
	readonly now: Now;
	readonly own: LoopsHere;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
	readonly onClose: () => void;
}) {
	const texts = useMessages(messages);
	const { t } = texts;
	const offered = useSessionModels(workspace, "new");
	const offers: Offers = ({ provider, model }) =>
		offered.kind === "ready" &&
		offered.rows.some((row) => row.provider === provider && row.models.some((each) => each.model === model));
	const from = codeOf(now);
	const { code, models, twice } = takeable(read.code, from, offers);
	const to = withFiles(from, code);
	const mergesByItself = from.settings.merge === "ask" && to.settings.merge === "by-itself";
	const notTaken = [
		...read.problems.map((problem) => problemWords(problem, texts)),
		...models.map((model) => t("fileNoModel", model)),
		...twice.map((name) => t("fileNameTwice", name)),
	];
	return (
		<SheetFrame onClose={onClose} title={t("fileReadTitle")}>
			{offered.kind === "loading" && models.length > 0 ? (
				<Text role="status">{t("fileModels")}</Text>
			) : (
				<CodeChange
					ask={mergesByItself ? { title: t("fileMerges"), text: t("mergeItselfLine") } : undefined}
					from={from}
					place={{ may, own }}
					press={t("fileApply")}
					same={t("fileSame")}
					to={to}
				>
					<NotTaken all={new Set(notTaken)} />
				</CodeChange>
			)}
		</SheetFrame>
	);
}

function NotTaken({ all }: { readonly all: ReadonlySet<string> }) {
	const { t } = useMessages(messages);
	if (all.size === 0) return null;
	return (
		<section aria-label={t("fileNotTaken")}>
			<RowHeading>{t("fileNotTaken")}</RowHeading>
			<ul className={styles.changes}>
				{[...all].map((problem) => (
					<li className={styles.change} key={problem}>
						<Text className={page.quiet}>{problem}</Text>
					</li>
				))}
			</ul>
		</section>
	);
}
