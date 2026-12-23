// A list of loops, and the ways to a new one.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { RowHeading, SheetFrame, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Adder } from "./access.ts";
import type { Loop, LoopId } from "./contract.ts";
import type { Unsaved } from "./draft.ts";
import { Editing } from "./loop-editing.tsx";
import { LoopSection, type Reader } from "./loop-section.tsx";
import styles from "./loops.module.css";
import { messages } from "./messages.ts";
import { ReadyMade } from "./ready-made.tsx";

const FORM = "loop";
const READY_MADE = "ready-made";

/** The draft of a loop not made yet, among those of the loops. */
const NEW = "";

export function LoopsList({
	loops,
	adder,
	...reader
}: Reader & { readonly loops: readonly Loop[]; readonly adder: Adder | undefined }) {
	const { t } = useMessages(messages);
	const { workspace, may, mayConfigure } = reader;
	const sheet = useSheet();
	const [open, setOpen] = useState<LoopId | typeof NEW>(NEW);
	// What is typed and not saved, by loop: closing the sheet loses nothing.
	const [drafts, setDrafts] = useState<Readonly<Record<string, Unsaved>>>({});
	const edit = (loop: LoopId | typeof NEW) => {
		setOpen(loop);
		sheet.open(FORM);
	};
	const shown = open === NEW ? undefined : loops.find(({ loop }) => loop === open);
	return (
		<section aria-label={t("yourLoops")} data-loops="">
			<RowHeading>{t("yourLoops")}</RowHeading>
			<Text className={styles.facts}>
				{t("yourLoopsLine")} {loops.length === 0 ? t("noLoops") : null}
			</Text>
			<Stack align="stretch" gap="medium">
				{loops.map((loop) => (
					<LoopSection
						key={loop.loop}
						loop={loop}
						may={may}
						mayConfigure={mayConfigure}
						onEdit={() => edit(loop.loop)}
						unsaved={drafts[loop.loop] !== undefined}
						workspace={workspace}
					/>
				))}
				{adder === undefined ? null : (
					<Stack direction="row" gap="small" wrap="wrap">
						<Button hierarchy="secondary" onClick={() => edit(NEW)}>
							{t("newLoop")}
						</Button>
						<Button hierarchy="secondary" onClick={() => sheet.open(READY_MADE)}>
							{t("readyMade")}
						</Button>
					</Stack>
				)}
			</Stack>
			{adder !== undefined && sheet.isOpen(READY_MADE) ? (
				<SheetFrame onClose={sheet.close} title={t("readyMade")}>
					<ReadyMade
						adder={adder}
						onAdded={(loop) => {
							if (loop === undefined) sheet.close();
							else edit(loop);
						}}
					/>
				</SheetFrame>
			) : null}
			{adder !== undefined && sheet.isOpen(FORM) && (open === NEW || shown !== undefined) ? (
				<SheetFrame onClose={sheet.close} title={shown?.name ?? t("newLoop")}>
					<Editing
						unsaved={drafts[open]}
						key={open}
						loop={shown}
						adder={adder}
						may={mayConfigure}
						onSaved={() => {
							if (sheet.isOpen(FORM)) sheet.close();
						}}
						setUnsaved={(unsaved) =>
							setDrafts(({ [open]: _before, ...others }) =>
								unsaved === undefined ? others : { ...others, [open]: unsaved },
							)
						}
						workspace={workspace}
					/>
				</SheetFrame>
			) : null}
		</section>
	);
}
