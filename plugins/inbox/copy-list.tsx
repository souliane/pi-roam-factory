// What a question or its reason has between backticks, one row each: the text in code letters, which the app lets one
// select, and a button that puts exactly it on the clipboard.

import { CopyButton, InlineCode } from "@earendil-works/elanor-react";
import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./copy-list.module.css";
import { messages } from "./messages.ts";

export function CopyList({ texts }: { readonly texts: readonly string[] }) {
	return (
		<ul className={styles.rows}>
			{texts.map((text) => (
				<CopyRow key={text} text={text} />
			))}
		</ul>
	);
}

function CopyRow({ text }: { readonly text: string }) {
	const { t } = useMessages(messages);
	const [refused, setRefused] = useState(false);
	return (
		<li>
			<div className={styles.row}>
				<InlineCode className={styles.text}>{text}</InlineCode>
				<CopyButton
					aria-label={t("copyText", text)}
					copiedLabel={t("copied")}
					// The line below says it, and reads itself out.
					errorLabel=""
					onClick={() => setRefused(false)}
					onCopyError={() => setRefused(true)}
					value={text}
				>
					{/* The button says which of the two, by its own state; both take one place, so it keeps its width. */}
					<span className={styles.words}>
						<span className={styles.copy}>{t("copy")}</span>
						<span className={styles.copied}>{t("copied")}</span>
					</span>
				</CopyButton>
			</div>
			<ErrorLine text={refused ? t("copyRefused") : undefined} />
		</li>
	);
}
