// The loops people make themselves, below the shipped ones, and the ways to a new one.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { ErrorLine, RowHeading, SheetFrame, useAction, useMessages, useSheet } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { MayConfigure } from "./access.ts";
import { TEMPLATES } from "./instructions.generated.ts";
import { messages } from "./messages.ts";
import type { Draft } from "./own-loop-draft.ts";
import { Editing } from "./own-loop-editing.tsx";
import { OwnLoopSection, type Reader } from "./own-loop-section.tsx";
import { OWN_LOOP_TEMPLATES, type OwnLoop, type OwnLoopId } from "./own-loops.ts";
import styles from "./pages.module.css";

const FORM = "own-loop";

/** The draft of a loop not made yet, among those of the loops. */
const NEW = "";

const TEMPLATE_NAMES = { "press-review": "pressReview" } as const;

export function OwnLoops({ loops, ...reader }: Reader & { readonly loops: readonly OwnLoop[] }) {
	const { t } = useMessages(messages);
	const { workspace, may, mayConfigure } = reader;
	const sheet = useSheet();
	const [open, setOpen] = useState<OwnLoopId | typeof NEW>(NEW);
	// What is typed and not saved, by loop: closing the sheet loses nothing.
	const [drafts, setDrafts] = useState<Readonly<Record<string, Draft>>>({});
	const edit = (loop: OwnLoopId | typeof NEW) => {
		setOpen(loop);
		sheet.open(FORM);
	};
	const shown = open === NEW ? undefined : loops.find(({ loop }) => loop === open);
	return (
		<section aria-label={t("ownLoops")} data-factory-own-loops="">
			<RowHeading>{t("ownLoops")}</RowHeading>
			<Text className={styles.facts}>
				{t("ownLoopsLine")} {loops.length === 0 ? t("ownLoopsNone") : null}
			</Text>
			<Stack align="stretch" gap="medium">
				{loops.map((loop) => (
					<OwnLoopSection
						key={loop.loop}
						loop={loop}
						may={may}
						mayConfigure={mayConfigure}
						onEdit={() => edit(loop.loop)}
						unsaved={drafts[loop.loop] !== undefined}
						workspace={workspace}
					/>
				))}
				{mayConfigure === undefined ? null : <Adding may={mayConfigure} onEdit={edit} />}
			</Stack>
			{mayConfigure !== undefined && sheet.isOpen(FORM) && (open === NEW || shown !== undefined) ? (
				<SheetFrame onClose={sheet.close} title={shown?.name ?? t("newOwnLoop")}>
					<Editing
						draft={drafts[open]}
						key={open}
						loop={shown}
						may={mayConfigure}
						onSaved={() => {
							if (sheet.isOpen(FORM)) sheet.close();
						}}
						setDraft={(draft) =>
							setDrafts(({ [open]: _before, ...others }) =>
								draft === undefined ? others : { ...others, [open]: draft },
							)
						}
						workspace={workspace}
					/>
				</SheetFrame>
			) : null}
		</section>
	);
}

/** A new loop from scratch, or begun from a template: made at the press, and opened to be made one's own. */
function Adding({
	may,
	onEdit,
}: {
	readonly may: MayConfigure;
	readonly onEdit: (loop: OwnLoopId | typeof NEW) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const begin = async (name: string, { template, when }: (typeof OWN_LOOP_TEMPLATES)[number]) => {
		const instruction = TEMPLATES[template] ?? "";
		const added = await action.run((ctx) => may.addOwnLoop({ name, instruction, when }, ctx));
		if (added.kind === "done") onEdit(added.value.loop);
	};
	return (
		<>
			<Stack direction="row" gap="small" wrap="wrap">
				<Button hierarchy="secondary" onClick={() => onEdit(NEW)}>
					{t("newOwnLoop")}
				</Button>
				{OWN_LOOP_TEMPLATES.map((template) => {
					const name = t(TEMPLATE_NAMES[template.template]);
					return (
						<Button
							hierarchy="secondary"
							key={template.template}
							onClick={() => void begin(name, template)}
							pending={action.pending}
						>
							{t("addTemplate", name)}
						</Button>
					);
				})}
			</Stack>
			<ErrorLine text={action.error} />
		</>
	);
}
