// A loop's instruction: a row with its first lines, opening the whole text in a sheet to change and save, or to put the
// shipped one back. What is typed and not saved survives closing the sheet.

import { Button, Field, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import {
	ConfirmPopover,
	ErrorLine,
	SheetFrame,
	useAction,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { MayConfigure } from "./access.ts";
import type { Loop } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

const EDITOR = "instruction";
const LONGEST = 20_000;

export function InstructionRow({
	loop,
	name,
	note,
	may,
}: {
	readonly loop: Loop;
	readonly name: string;
	/** Adds to the row's sentence where the text comes from. */
	readonly note: (line: string) => string;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const [draft, setDraft] = useState<string>();
	const changed = may !== undefined && draft !== undefined && draft !== loop.instruction;
	return (
		<>
			<ValueRow
				data={{ "data-factory-instruction": loop.loop }}
				description={changed ? t("unsaved") : note(t(loop.shipped ? "instructionShipped" : "instructionChanged"))}
				label={t("instruction")}
				onChoose={() => sheet.open(EDITOR)}
			/>
			{sheet.isOpen(EDITOR) ? (
				<SheetFrame onClose={sheet.close} title={`${name}: ${t("instruction")}`}>
					{may === undefined ? (
						<Text className={styles.whole}>{loop.instruction}</Text>
					) : (
						<Editor draft={draft} loop={loop} may={may} name={name} setDraft={setDraft} />
					)}
				</SheetFrame>
			) : null}
		</>
	);
}

function Editor({
	loop,
	name,
	may,
	draft,
	setDraft,
}: {
	readonly loop: Loop;
	readonly name: string;
	readonly may: MayConfigure;
	readonly draft: string | undefined;
	readonly setDraft: (change: (draft: string | undefined) => string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const [saved, setSaved] = useState(false);
	const text = draft ?? loop.instruction;
	const valid = text.trim() !== "" && text.length <= LONGEST;
	const save = async () => {
		const result = await action.run((ctx) => may.changeLoop({ loop: loop.loop, instruction: text }, ctx));
		if (result.kind !== "done") return;
		setDraft((now) => (now === text ? undefined : now));
		setSaved(true);
	};
	return (
		<Stack align="stretch" gap="medium">
			<Field.Root invalid={!valid}>
				<Field.Label>{t("instructionLine", name)}</Field.Label>
				<TextArea
					onValueChange={(next: string) => {
						setSaved(false);
						setDraft(() => next);
					}}
					rows={14}
					value={text}
				/>
				<Field.Description role="status">
					{valid ? null : t("instructionInvalid")}
					{valid && saved ? t("saved") : null}
				</Field.Description>
			</Field.Root>
			<ErrorLine text={action.error} />
			<Stack direction="row" gap="small" wrap="wrap">
				<Button disabled={!valid || text === loop.instruction} onClick={() => void save()} pending={action.pending}>
					{t("save")}
				</Button>
				{loop.shipped && draft === undefined ? null : (
					<ConfirmPopover
						act={t("backToShipped")}
						onConfirm={async (ctx) => {
							if (!loop.shipped) await may.changeLoop({ loop: loop.loop, instruction: null }, ctx);
							setDraft(() => undefined);
						}}
						text={t("backWarning", name)}
						title={t("backQuestion")}
						trigger={<Button hierarchy="tertiary">{t("backToShipped")}</Button>}
					/>
				)}
			</Stack>
		</Stack>
	);
}
