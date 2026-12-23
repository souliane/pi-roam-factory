// One item: a box to tick it off, what it says, who is on it and what it waits for, its links; and, opened by a press,
// the fields to change it.

import { Checkbox, Link } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useComponent, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TranscriptEntryLink } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import type { From, Item } from "./contract.ts";
import { ItemEditor } from "./item-editor.tsx";
import { messages } from "./messages.ts";
import styles from "./todo.module.css";
import type { MayWrite } from "./todo-view.tsx";

export function ItemLine({
	item,
	group,
	may,
}: {
	readonly item: Item;
	/** The items it stands among. */
	readonly group: readonly Item[];
	readonly may: MayWrite | undefined;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const [open, setOpen] = useState(false);
	const { text } = item;
	const isDone = item.state === "done";
	const tick = () => {
		const state = isDone ? "open" : "done";
		void action.run(async (ctx) => may?.change({ changes: [{ item: item.item, state }] }, ctx));
	};
	return (
		<li className={styles.line} data-todo-item={item.item} data-todo-state={item.state}>
			<Checkbox.Root
				aria-label={t(isDone ? "untick" : "tick", text)}
				checked={isDone}
				disabled={may === undefined || action.pending}
				onCheckedChange={tick}
			>
				<Checkbox.Indicator />
			</Checkbox.Root>
			{may === undefined ? (
				<span className={styles.text}>{text}</span>
			) : (
				<button
					aria-expanded={open}
					aria-label={t("change", text)}
					className={styles.text}
					onClick={() => setOpen(!open)}
					type="button"
				>
					{text}
				</button>
			)}
			<Details item={item} />
			<ErrorLine text={action.error} />
			{open && may !== undefined ? (
				<ItemEditor group={group} item={item} may={may} onClose={() => setOpen(false)} />
			) : null}
		</li>
	);
}

/** What else is known of it, each only when it is. */
function Details({ item: { who, waitsFor, doneWhen, proof, links, from } }: { readonly item: Item }) {
	const { t } = useMessages(messages);
	const facts = [
		who === "" ? "" : t("who", who),
		waitsFor === "" ? "" : t("waitsFor", waitsFor),
		doneWhen === "" || proof !== "" ? "" : t("doneWhen", doneWhen),
		proof,
	].filter((fact) => fact !== "");
	if (facts.length === 0 && links.length === 0 && from === null) return null;
	return (
		<div className={styles.details}>
			{facts.map((fact) => (
				<span key={fact}>{fact}</span>
			))}
			{links.map(({ title, url }) => (
				<Link href={url} key={url} rel="noopener noreferrer" target="_blank">
					{title}
				</Link>
			))}
			{from === null ? null : <Message from={from} />}
		</div>
	);
}

/** The way to the message it comes from, where the app can show one. */
function Message({ from: { session, conversation, entry } }: { readonly from: From }) {
	const { t } = useMessages(messages);
	const EntryLink = useComponent(TranscriptEntryLink);
	if (EntryLink === undefined) return null;
	return (
		<EntryLink conversation={conversation} entry={entry} session={session}>
			{(href) => <Link href={href}>{t("message")}</Link>}
		</EntryLink>
	);
}
