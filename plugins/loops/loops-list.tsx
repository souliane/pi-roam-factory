// A list of loops, and the ways to a new one.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { RowHeading, SheetFrame, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "../shared/page.module.css";
import type { Adder } from "./access.ts";
import { LOOP_TEMPLATES, type Loop, type LoopId, type LoopTemplate } from "./contract.ts";
import type { Unsaved } from "./draft.ts";
import { Editing } from "./loop-editing.tsx";
import { LoopSection, type Reader } from "./loop-section.tsx";
import { messages } from "./messages.ts";
import { ReadyMade } from "./ready-made.tsx";

const FORM = "loop";
const READY_MADE = "ready-made";

/** The draft of a loop not made yet, among those of the loops: an empty one, or one of each ready-made one. */
const NEW = "";
type NewOne = typeof NEW | LoopTemplate["template"];

/** What was saved last, in words. Kept above the list: the first loop of a place comes with another list. */
export type Saying = {
	readonly said: string | undefined;
	readonly say: (words: string | undefined) => void;
};

export function LoopsList({
	loops,
	adder,
	said,
	say,
	...reader
}: Reader & Saying & { readonly loops: readonly Loop[]; readonly adder: Adder | undefined }) {
	const { t } = useMessages(messages);
	const { workspace, may, mayConfigure } = reader;
	const sheet = useSheet();
	const [open, setOpen] = useState<LoopId | NewOne>(NEW);
	// What is typed and not saved, by loop: closing the sheet loses nothing.
	const [drafts, setDrafts] = useState<Readonly<Record<string, Unsaved>>>({});
	const edit = (loop: LoopId | NewOne) => {
		say(undefined);
		setOpen(loop);
		sheet.open(FORM);
	};
	const shown = loops.find(({ loop }) => loop === open);
	const isNew = open === NEW || LOOP_TEMPLATES.some(({ template }) => template === open);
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
				<Text role="status">{said}</Text>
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
						onPick={(template, draft) => {
							// What was written into it before and not saved is still there.
							setDrafts((all) => ({ [template]: { draft, before: draft }, ...all }));
							edit(template);
						}}
					/>
				</SheetFrame>
			) : null}
			{adder !== undefined && sheet.isOpen(FORM) && (isNew || shown !== undefined) ? (
				<SheetFrame onClose={sheet.close} title={shown?.name ?? t("newLoop")}>
					<Editing
						unsaved={drafts[open]}
						key={open}
						loop={shown}
						adder={adder}
						may={mayConfigure}
						onSaved={(name) => {
							say(t(isNew ? "savedOff" : "saved", name));
							// The list of the ready-made ones may be open below it: that is done with, too.
							while (sheet.isOpen(FORM) || sheet.isOpen(READY_MADE)) sheet.close();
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
