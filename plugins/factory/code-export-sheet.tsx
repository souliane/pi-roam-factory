// "Save as files": what goes into the archive, what may be added, and the download.

import { ButtonLink, Stack, Text } from "@earendil-works/elanor-react";
import { CheckRow, RowList, SheetFrame, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./code.module.css";
import { codeOf, type Now } from "./code.ts";
import { filesOf, shared, wordsInside } from "./code-files.ts";
import { messages } from "./messages.ts";
import { Told } from "./setup-notices.tsx";
import { zipped } from "./zip.ts";

/** What the browser names the file. */
const FILE_NAME = "factory.zip";

export function ExportSheet({ now, onClose }: { readonly now: Now; readonly onClose: () => void }) {
	const { t, locale } = useMessages(messages);
	const [repositories, addRepositories] = useState(false);
	const [privateWords, addPrivateWords] = useState(false);
	const files = filesOf(shared(codeOf(now), { repositories, privateWords }));
	const inside = privateWords ? [] : wordsInside(files, now.settings.privateWords);
	return (
		<SheetFrame onClose={onClose} title={t("fileSave")}>
			<Stack align="stretch" gap="medium">
				<Text>{t("fileHas")}</Text>
				<RowList>
					<CheckRow checked={repositories} label={t("fileRepositories")} onChange={addRepositories} />
					<CheckRow checked={privateWords} label={t("filePrivateWords")} onChange={addPrivateWords} />
				</RowList>
				{inside.length === 0 ? null : (
					<Told semantic="warning">{t("fileWordsInside", new Intl.ListFormat(locale).format(inside))}</Told>
				)}
				<div className={styles.foot}>
					<ButtonLink
						data-factory-file=""
						download={FILE_NAME}
						href={`data:application/zip;base64,${base64(zipped(files))}`}
					>
						{t("fileDownload")}
					</ButtonLink>
				</div>
			</Stack>
		</SheetFrame>
	);
}

function base64(bytes: Uint8Array): string {
	return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
}
