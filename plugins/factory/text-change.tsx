// The lines two texts differ in, folded behind how many there are; the lines both have are left out.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useMemo, useState } from "react";
import styles from "./code.module.css";
import { messages } from "./messages.ts";
import { type Line, textDifference } from "./text-difference.ts";

export function TextChange({ from, to, what }: { readonly from: string; readonly to: string; readonly what: string }) {
	const { t } = useMessages(messages);
	const [open, setOpen] = useState(false);
	const lines = useMemo(() => textDifference(from, to).filter(({ kind }) => kind !== "same"), [from, to]);
	return (
		<Stack align="stretch" gap="xSmall">
			<div className={styles.head}>
				<Text className={styles.quiet}>{t(from === "" ? "linesOf" : "linesDiffer", lines.length)}</Text>
				<Button
					aria-expanded={open}
					aria-label={t("partOf", t("showLines"), what)}
					hierarchy="tertiary"
					onClick={() => setOpen(!open)}
				>
					{t("showLines")}
				</Button>
			</div>
			{open ? (
				<ul className={styles.lines}>
					{lines.map((line, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the same line may come twice, and the list is only shown.
						<ChangedLine key={index} line={line} />
					))}
				</ul>
			) : null}
		</Stack>
	);
}

function ChangedLine({ line: { kind, text } }: { readonly line: Line }) {
	const { t } = useMessages(messages);
	const shown = text === "" ? t("lineEmpty") : text;
	return (
		<li className={styles.line}>
			<span className={styles.mark}>{t(kind === "gone" ? "lineGone" : "lineNew")}</span>{" "}
			{kind === "gone" ? <del>{shown}</del> : <ins>{shown}</ins>}
		</li>
	);
}
