// The words that never get into a public repository: how many there are, and a sheet with one on each line.

import { Button, Field, Stack, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, SheetFrame, useAction, useMessages, useSheet, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { MayConfigure } from "./access.ts";
import { messages } from "./messages.ts";

const SHEET = "private-words";

export function PrivateWordsRow({
	words,
	note,
	may,
}: {
	readonly words: readonly string[];
	/** Where they come from; may be empty. */
	readonly note: string;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const [draft, setDraft] = useState<string>();
	return (
		<>
			<ValueRow
				description={`${t("privateWordsLine")} ${note}`.trim()}
				label={t("privateWords")}
				value={t("privateWordsCount", words.length)}
				{...(may === undefined ? {} : { onChoose: () => sheet.open(SHEET) })}
			/>
			{may !== undefined && sheet.isOpen(SHEET) ? (
				<SheetFrame onClose={sheet.close} title={t("privateWords")}>
					<Editor
						may={may}
						onSaved={() => {
							setDraft(undefined);
							if (sheet.isOpen(SHEET)) sheet.close();
						}}
						setText={setDraft}
						text={draft ?? words.join("\n")}
					/>
				</SheetFrame>
			) : null}
		</>
	);
}

function Editor({
	text,
	setText,
	may,
	onSaved,
}: {
	readonly text: string;
	readonly setText: (text: string) => void;
	readonly may: MayConfigure;
	readonly onSaved: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const privateWords = [...new Set(text.split("\n").map((line) => line.trim()))].filter((word) => word !== "");
	const fits = privateWords.length <= 200 && privateWords.every((word) => word.length <= 100);
	const save = async () => {
		const saved = await action.run((ctx) => may.changeSettings({ privateWords }, ctx));
		if (saved.kind === "done") onSaved();
	};
	return (
		<Stack align="stretch" gap="medium">
			<Field.Root invalid={!fits}>
				<Field.Label>{t("privateWordsField")}</Field.Label>
				<TextArea onValueChange={setText} rows={10} value={text} />
				<Field.Description role="status">{fits ? null : t("privateWordsTooMany")}</Field.Description>
			</Field.Root>
			<ErrorLine text={action.error} />
			<Stack align="end">
				<Button disabled={!fits} onClick={() => void save()} pending={action.pending}>
					{t("save")}
				</Button>
			</Stack>
		</Stack>
	);
}
