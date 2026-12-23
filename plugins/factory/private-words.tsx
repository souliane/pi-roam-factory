// The words kept out of what is pushed and posted in a public repository: how many there are, and a sheet with one on each line.

import { Button, Field, Stack, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, SheetFrame, useAction, useMessages, useSheet, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { MayConfigure } from "./access.ts";
import { messages } from "./messages.ts";

const SHEET = "private-words";

export function PrivateWordsRow({
	words,
	may,
}: {
	readonly words: readonly string[];
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const [draft, setDraft] = useState<string>();
	const saved = () => {
		setDraft(undefined);
		if (sheet.isOpen(SHEET)) sheet.close();
	};
	return (
		<>
			<ValueRow
				description={t("privateWordsLine")}
				label={t("privateWords")}
				value={t("privateWordsCount", words.length)}
				{...(may === undefined ? {} : { onChoose: () => sheet.open(SHEET) })}
			/>
			{may !== undefined && sheet.isOpen(SHEET) ? (
				<SheetFrame onClose={sheet.close} title={t("privateWords")}>
					<Words may={may} onSaved={saved} setText={setDraft} text={draft ?? words.join("\n")} />
				</SheetFrame>
			) : null}
		</>
	);
}

function Words({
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
	const lines = [...new Set(text.split("\n").map((line) => line.trim()))].filter((line) => line !== "");
	const fits = lines.length <= 200 && lines.every((line) => line.length <= 100);
	const save = async () => {
		const saved = await action.run((ctx) => may.changeSettings({ privateWords: lines }, ctx));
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
