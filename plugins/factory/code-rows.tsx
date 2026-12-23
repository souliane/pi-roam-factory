// A factory as files, for a person who may change it: a row to save them, and one to read some in.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type ChangeEvent, useRef, useState } from "react";
import type { LoopsHere } from "../loops/contract.ts";
import { useNow } from "../shared/now.ts";
import type { MayConfigure } from "./access.ts";
import { agoIn } from "./ago.ts";
import styles from "./code.module.css";
import type { Now } from "./code.ts";
import { ExportSheet } from "./code-export-sheet.tsx";
import type { CodeFile } from "./code-files.ts";
import { ImportSheet } from "./code-import-sheet.tsx";
import { type Read, readCode } from "./code-read.ts";
import type { SettingsCopy } from "./copy-sync.ts";
import { messages } from "./messages.ts";
import { refusalWords } from "./problem-words.ts";
import { unzipped } from "./zip.ts";

const SAVE = "code-save";
const READ = "code-read";

export function AsFiles({
	copy,
	now,
	own,
	workspace,
	may,
}: {
	readonly copy: SettingsCopy;
	readonly now: Now;
	readonly own: LoopsHere;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	return (
		<section aria-label={t("file")} data-factory-files="">
			<RowHeading>{t("file")}</RowHeading>
			<RowList>
				<ValueRow description={t("fileSaveLine")} label={t("fileSave")} onChoose={() => sheet.open(SAVE)} />
				<ReadRow may={may} now={now} own={own} workspace={workspace} />
			</RowList>
			<Kept copy={copy} />
			{sheet.isOpen(SAVE) ? <ExportSheet now={now} onClose={sheet.close} /> : null}
		</section>
	);
}

/** The copy that is kept without anybody asking for it. */
function Kept({ copy: { writtenAt, failure } }: { readonly copy: SettingsCopy }) {
	const texts = useMessages(messages);
	const { t } = texts;
	const now = useNow();
	if (failure !== null) return <ErrorLine text={t("copyFailed", failure)} />;
	return writtenAt === null ? null : <RowNote>{t("copyKept", agoIn(writtenAt, now, texts))}</RowNote>;
}

function ReadRow({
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
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const field = useRef<HTMLInputElement>(null);
	const { read, problem, choose } = useChosenFiles(() => sheet.open(READ));
	const chosen = (event: ChangeEvent<HTMLInputElement>) => {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = "";
		if (files.length > 0) void choose(files);
	};
	return (
		<>
			<ValueRow description={t("fileReadLine")} label={t("fileRead")} onChoose={() => field.current?.click()} />
			<li className={problem === undefined ? styles.hidden : undefined}>
				<input
					accept=".zip,.json,.md,application/zip,application/json,text/markdown"
					aria-label={t("fileChoose")}
					className={styles.hidden}
					multiple
					onChange={chosen}
					ref={field}
					type="file"
				/>
				<ErrorLine text={problem} />
			</li>
			{read !== undefined && sheet.isOpen(READ) ? (
				<ImportSheet may={may} now={now} onClose={sheet.close} own={own} read={read} workspace={workspace} />
			) : null}
		</>
	);
}

/** Reads the files a person chose; `onRead` once they are read, `problem` when they are no factory. */
function useChosenFiles(onRead: () => void) {
	const texts = useMessages(messages);
	const { t } = texts;
	// The newest choice: slower files chosen before it show nothing.
	const newest = useRef<readonly File[]>(undefined);
	const [read, setRead] = useState<Read>();
	const [problem, setProblem] = useState<string>();
	const take = (files: readonly CodeFile[] | undefined) => {
		const said = files === undefined ? undefined : readCode(files);
		if (said === undefined) setProblem(t("fileNoArchive"));
		else if (said.kind === "refused") setProblem(refusalWords(said, texts));
		else {
			setProblem(undefined);
			setRead(said);
			onRead();
		}
	};
	const choose = async (files: readonly File[]) => {
		newest.current = files;
		const show = await contentsOf(files).then(
			(contents) => () => take(contents),
			(error: unknown) => () => setProblem(t("fileUnreadable", String(error))),
		);
		if (newest.current === files) show();
	};
	return { read, problem, choose };
}

/** What `files` hold: an archive's files, or themselves; `undefined`: the archive can't be opened. */
async function contentsOf(files: readonly File[]): Promise<readonly CodeFile[] | undefined> {
	const [first] = files;
	if (files.length === 1 && first?.name.toLowerCase().endsWith(".zip"))
		return unzipped(new Uint8Array(await first.arrayBuffer()));
	return Promise.all(files.map(async (file) => ({ path: file.name, text: await file.text() })));
}
