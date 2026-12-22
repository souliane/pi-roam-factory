// A factory as files, for a person who may change it: a row to save them, and one to read some in.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, RowHeading, RowList, useMessages, useSheet, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { type ChangeEvent, useRef, useState } from "react";
import type { MayConfigure } from "./access.ts";
import styles from "./code.module.css";
import type { Now } from "./code.ts";
import { ExportSheet } from "./code-export-sheet.tsx";
import type { CodeFile } from "./code-files.ts";
import { ImportSheet } from "./code-import-sheet.tsx";
import { type Read, type Refused, readCode } from "./code-read.ts";
import { messages } from "./messages.ts";
import { unzipped } from "./zip.ts";

const SAVE = "code-save";
const READ = "code-read";

const REFUSED = {
	"no-factory-file": "fileNoFactory",
	"no-json": "fileNoJson",
	"other-file": "fileOther",
	newer: "fileNewer",
} as const;

export function AsFiles({
	now,
	workspace,
	may,
}: {
	readonly now: Now;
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
				<ReadRow may={may} now={now} workspace={workspace} />
			</RowList>
			{sheet.isOpen(SAVE) ? <ExportSheet now={now} onClose={sheet.close} /> : null}
		</section>
	);
}

function ReadRow({
	now,
	workspace,
	may,
}: {
	readonly now: Now;
	readonly workspace: WorkspaceId;
	readonly may: MayConfigure;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const field = useRef<HTMLInputElement>(null);
	// The newest choice: slower files chosen before it show nothing.
	const chosen = useRef(0);
	const [read, setRead] = useState<Read>();
	const [problem, setProblem] = useState<string>();
	const refusal = ({ refused, line }: Refused) =>
		refused === "no-json" && line !== undefined ? t("fileNoJsonAt", line) : t(REFUSED[refused]);
	const readIn = (files: readonly CodeFile[] | undefined) => {
		if (files === undefined) return setProblem(t("fileNoArchive"));
		const said = readCode(files);
		if ("refused" in said) return setProblem(refusal(said));
		setProblem(undefined);
		setRead(said);
		sheet.open(READ);
	};
	const choose = async (event: ChangeEvent<HTMLInputElement>) => {
		const files = [...(event.currentTarget.files ?? [])];
		event.currentTarget.value = "";
		if (files.length === 0) return;
		chosen.current += 1;
		const mine = chosen.current;
		try {
			const contents = await contentsOf(files);
			if (chosen.current === mine) readIn(contents);
		} catch (error) {
			if (chosen.current === mine)
				setProblem(t("fileUnreadable", error instanceof Error ? error.message : String(error)));
		}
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
					onChange={(event) => void choose(event)}
					ref={field}
					type="file"
				/>
				<ErrorLine text={problem} />
			</li>
			{read !== undefined && sheet.isOpen(READ) ? (
				<ImportSheet may={may} now={now} onClose={sheet.close} read={read} workspace={workspace} />
			) : null}
		</>
	);
}

/** What `files` hold: an archive's files, or themselves; `undefined`: the archive can't be opened. */
async function contentsOf(files: readonly File[]): Promise<readonly CodeFile[] | undefined> {
	const [first] = files;
	if (files.length === 1 && first?.name.toLowerCase().endsWith(".zip"))
		return unzipped(new Uint8Array(await first.arrayBuffer()));
	return Promise.all(files.map(async (file) => ({ path: file.name, text: await file.text() })));
}
