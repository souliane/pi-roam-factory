// How a factory differs from what is shipped: one line in the settings with the count, and a sheet with each thing, its
// value and the shipped one, and a way back. `useShippedNote` says the same in a setting's own row.

import { Button, Text } from "@earendil-works/elanor-react";
import {
	ConfirmPopover,
	ErrorLine,
	RowList,
	SheetFrame,
	useAction,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import type { MayConfigure } from "./access.ts";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import { type Change, keyOf, make, type Place } from "./code-change.ts";
import { backToShipped } from "./code-difference.ts";
import { useChangeWords } from "./code-words.tsx";
import { messages } from "./messages.ts";
import { TextChange } from "./text-change.tsx";

const SHEET = "differences";

export function Differences({ now, may }: { readonly now: Now; readonly may: MayConfigure | undefined }) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const back = backToShipped(codeOf(now));
	const place = may === undefined ? undefined : { may, ownLoops: now.ownLoops };
	return (
		<>
			{back.length === 0 ? null : (
				<RowList>
					<ValueRow
						data={{ "data-factory-differs": String(back.length) }}
						description={t("differsLine")}
						label={t("differs", back.length)}
						onChoose={() => sheet.open(SHEET)}
					/>
				</RowList>
			)}
			{sheet.isOpen(SHEET) ? (
				<SheetFrame onClose={sheet.close} title={t("differsTitle")}>
					{back.length === 0 ? <Text role="status">{t("differsNone")}</Text> : null}
					<ul className={styles.changes}>
						{back.map((change) => (
							<Difference change={change} key={keyOf(change)} place={place} />
						))}
					</ul>
				</SheetFrame>
			) : null}
		</>
	);
}

function Difference({ change, place }: { readonly change: Change; readonly place: Place | undefined }) {
	const { t } = useMessages(messages);
	const { what, from, to, texts } = useChangeWords()(change);
	const action = useAction(place?.may);
	return (
		<li className={styles.change} data-factory-difference={keyOf(change)}>
			<div className={styles.head}>
				<Text className={styles.what}>{what}</Text>
				{place === undefined ? null : texts === undefined ? (
					<Button
						aria-label={t("takeBackOf", what)}
						hierarchy="secondary"
						onClick={() => void action.run((ctx) => make(change, place, ctx))}
						pending={action.pending}
					>
						{t("takeBack")}
					</Button>
				) : (
					<ConfirmPopover
						act={t("takeBack")}
						onConfirm={(ctx) => make(change, place, ctx)}
						text={t("takeBackWarning")}
						title={t("backQuestion")}
						trigger={
							<Button aria-label={t("takeBackOf", what)} hierarchy="secondary">
								{t("takeBack")}
							</Button>
						}
					/>
				)}
			</div>
			{texts === undefined ? (
				<Text className={styles.quiet}>{t("nowAndShipped", String(from), String(to))}</Text>
			) : (
				<TextChange from={texts.from} to={texts.to} what={what} />
			)}
			<ErrorLine text={action.error} />
		</li>
	);
}

/** Adds to a row's sentence what is shipped, where the row's value (its `keyOf`) differs. */
export function useShippedNote(now: Now): (key: string, line: string) => string {
	const { t } = useMessages(messages);
	const words = useChangeWords();
	const back = new Map(backToShipped(codeOf(now)).map((change) => [keyOf(change), change]));
	return (key, line) => {
		const change = back.get(key);
		return change === undefined ? line : t("shippedIs", line, String(words(change).to)).trim();
	};
}
