// The list: a line to add something, the groups, and what is done folded below them.

import { Button, Input, Stack } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	ExpandLessIcon,
	ExpandMoreIcon,
	RowHeading,
	RowNote,
	type ThingViewProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { Item, TodoKind } from "./contract.ts";
import { GROUPS } from "./groups.ts";
import { ItemLine } from "./item-line.tsx";
import { messages } from "./messages.ts";
import styles from "./todo.module.css";

/** What the view reads. */
export const TODO_READ = ["items"] as const;

type Held = ThingViewProps<typeof TodoKind, typeof TODO_READ, undefined>["held"];

/** What a person may do to the list; `undefined`: only look. */
export type MayWrite = NonNullable<Held["can"]["write"]>;

export function TodoScreen({ held }: ThingViewProps<typeof TodoKind, typeof TODO_READ, undefined>) {
	const { t } = useMessages(messages);
	const { items } = held.data;
	const may = held.can.write;
	const done = items.filter(({ state }) => state === "done");
	return (
		<div className={styles.page} data-todo="">
			{may === undefined ? null : <NewLine may={may} />}
			{items.length === done.length ? <RowNote>{t("empty")}</RowNote> : null}
			{GROUPS.map(({ state, title }) => (
				<Group items={items.filter((item) => item.state === state)} key={state} may={may} title={t(title)} />
			))}
			{done.length === 0 ? null : <Done items={done} may={may} />}
		</div>
	);
}

type GroupProps = { readonly items: readonly Item[]; readonly may: MayWrite | undefined };

function Group({ title, items, may }: GroupProps & { readonly title: string }) {
	if (items.length === 0) return null;
	return (
		<section aria-label={title}>
			<RowHeading>{title}</RowHeading>
			<Lines items={items} may={may} />
		</section>
	);
}

function Lines({ items, may }: GroupProps) {
	return (
		<ul className={styles.lines}>
			{items.map((item) => (
				<ItemLine group={items} item={item} key={item.item} may={may} />
			))}
		</ul>
	);
}

/** What is done, the newest first. */
function Done({ items, may }: GroupProps) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const newest = [...items].sort((a, b) => b.changedAt - a.changedAt);
	return (
		<section>
			<button aria-expanded={open} className={styles.fold} onClick={() => setOpen(!open)} type="button">
				{t("done", items.length)}
				{open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
			</button>
			{open ? <Lines items={newest} may={may} /> : null}
		</section>
	);
}

/** Adds what a person writes; Enter is enough, and the next one can be written at once. */
function NewLine({ may }: { readonly may: MayWrite }) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const [text, setText] = useState("");
	const add = async () => {
		const given = text.trim();
		if (given === "" || action.pending) return;
		const added = await action.run((ctx) => may.add({ items: [{ text: given }] }, ctx));
		if (added.kind === "done") setText((now) => (now === text ? "" : now));
	};
	return (
		<>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					void add();
				}}
			>
				<Stack align="center" direction="row" gap="small">
					<Input
						aria-label={t("newItem")}
						autoComplete="off"
						className={styles.field}
						maxLength={500}
						onValueChange={setText}
						placeholder={t("newItem")}
						value={text}
					/>
					<Button pending={action.pending} type="submit">
						{t("add")}
					</Button>
				</Stack>
			</form>
			<ErrorLine text={action.error} />
		</>
	);
}
