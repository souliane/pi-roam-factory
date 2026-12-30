// The fields of one item, saved together; its place in the list; and Remove.

import { Button, Input, Stack, TextArea } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Item } from "./contract.ts";
import { stepOf } from "./groups.ts";
import { messages } from "./messages.ts";
import styles from "./todo.module.css";
import type { MayWrite } from "./todo-view.tsx";

const FIELDS = [
	{ field: "text", label: "text", as: TextArea },
	{ field: "who", label: "whoField", as: Input },
	{ field: "doneWhen", label: "doneWhenField", as: Input },
] as const;

type Props = {
	readonly item: Item;
	/** The items it stands among. */
	readonly group: readonly Item[];
	readonly may: MayWrite;
	readonly onClose: () => void;
};

export function ItemEditor({ item, group, may, onClose }: Props) {
	return (
		<div className={styles.editor}>
			<Fields item={item} may={may} onClose={onClose} />
			<Acts group={group} item={item} may={may} />
		</div>
	);
}

function Fields({ item, may, onClose }: Omit<Props, "group">) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	// Only what the person wrote: somebody else may change the rest meanwhile.
	const [written, setWritten] = useState<{ text?: string; who?: string; doneWhen?: string }>({});
	const save = async () => {
		const saved = await action.run((ctx) => may.change({ changes: [{ item: item.item, ...written }] }, ctx));
		if (saved.kind === "done") onClose();
	};
	return (
		<form
			className={styles.fields}
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			{FIELDS.map(({ field, label, as: Field }) => (
				<div className={styles.label} key={field}>
					<span aria-hidden="true">{t(label)}</span>
					<Field
						aria-label={t(label)}
						autoComplete="off"
						maxLength={500}
						onValueChange={(value) => setWritten((now) => ({ ...now, [field]: value }))}
						value={written[field] ?? item[field]}
					/>
				</div>
			))}
			<Stack align="stretch" direction="row" gap="small" wrap="wrap">
				<Button disabled={written.text?.trim() === ""} pending={action.pending} type="submit">
					{t("save")}
				</Button>
				<Button hierarchy="tertiary" onClick={onClose}>
					{t("cancel")}
				</Button>
			</Stack>
			<ErrorLine text={action.error} />
		</form>
	);
}

function Acts({ item: { item }, group, may }: Omit<Props, "onClose">) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const [up, down] = [stepOf(group, item, "up"), stepOf(group, item, "down")];
	const step = (to: typeof up) => {
		if (to !== undefined) void action.run((ctx) => may.move({ item, ...to }, ctx));
	};
	return (
		<>
			<Stack align="stretch" direction="row" gap="small" wrap="wrap">
				<Button disabled={up === undefined || action.pending} hierarchy="tertiary" onClick={() => step(up)}>
					{t("up")}
				</Button>
				<Button disabled={down === undefined || action.pending} hierarchy="tertiary" onClick={() => step(down)}>
					{t("down")}
				</Button>
				<Button
					hierarchy="tertiary"
					onClick={() => void action.run((ctx) => may.remove({ item }, ctx))}
					pending={action.pending}
				>
					{t("remove")}
				</Button>
			</Stack>
			<ErrorLine text={action.error} />
		</>
	);
}
