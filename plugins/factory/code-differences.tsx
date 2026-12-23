// How a factory differs from what is shipped: one line in the settings with the count, and a sheet with each thing, its
// value and the shipped one, and a way back. `useOriginNote` says the same in a setting's own row.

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
import type { LoopsHere } from "../loops/contract.ts";
import { deviceZone } from "../shared/when.ts";
import type { MayConfigure } from "./access.ts";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import { type Change, keyOf, make, type Place } from "./code-change.ts";
import { backToShipped } from "./code-difference.ts";
import { originsOf } from "./code-origin.ts";
import { codeIn } from "./code-stored.ts";
import type { CodeSource } from "./code-sync.ts";
import { changeWords } from "./code-words.ts";
import { messages } from "./messages.ts";
import { TextChange } from "./text-change.tsx";

const SHEET = "differences";

export function Differences({
	now,
	own,
	may,
}: {
	readonly now: Now;
	readonly own: LoopsHere;
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const sheet = useSheet();
	const back = backToShipped(codeOf(now));
	const place = may === undefined ? undefined : { may, own };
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
	const {
		what,
		from = "",
		to = "",
		texts,
	} = changeWords(change, { ...useMessages(messages), readerZone: deviceZone() });
	return (
		<li className={styles.change} data-factory-difference={keyOf(change)}>
			<div className={styles.head}>
				<Text className={styles.what}>{what}</Text>
				{place === undefined ? null : <WayBack change={change} place={place} what={what} />}
			</div>
			{texts === undefined ? (
				<Text className={styles.quiet}>{t("nowAndShipped", from, to)}</Text>
			) : (
				<TextChange from={texts.from} to={texts.to} what={what} />
			)}
		</li>
	);
}

/** The button that takes one thing back; a text is somebody's work, so that asks first. */
function WayBack({ change, place, what }: { readonly change: Change; readonly place: Place; readonly what: string }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const label = t("takeBackOf", what);
	if (change.kind === "loop" && change.field === "text")
		return (
			<ConfirmPopover
				act={t("takeBack")}
				onConfirm={(ctx) => make(change, place, ctx)}
				text={t("takeBackWarning")}
				title={t("backQuestion")}
				trigger={
					<Button aria-label={label} hierarchy="secondary">
						{t("takeBack")}
					</Button>
				}
			/>
		);
	return (
		<>
			<Button
				aria-label={label}
				hierarchy="secondary"
				onClick={() => void action.run((ctx) => make(change, place, ctx))}
				pending={action.pending}
			>
				{t("takeBack")}
			</Button>
			<ErrorLine text={action.error} />
		</>
	);
}

/**
 * Adds to a row's sentence what is shipped, where the row's value (its `keyOf`) differs, and where the value comes from,
 * once a repository holds the factory's code.
 */
export function useOriginNote(now: Now, source: CodeSource | null): (key: string, line: string) => string {
	const texts = useMessages(messages);
	const { t } = texts;
	const here = codeOf(now);
	const back = new Map(backToShipped(here).map((change) => [keyOf(change), change]));
	const originOf = originsOf(here, codeIn(source?.there ?? ""));
	const originWords = (key: string) => {
		const origin = source === null ? "shipped" : originOf(key);
		if (origin === "shipped") return "";
		return origin === "here" ? t("originHere") : t("originRepository", source?.repository ?? "");
	};
	return (key, line) => {
		const change = back.get(key);
		const words = change === undefined ? undefined : changeWords(change, texts);
		const shipped = words?.to === undefined ? line : t("shippedIs", line, words.to);
		return `${shipped} ${originWords(key)}`.trim();
	};
}
