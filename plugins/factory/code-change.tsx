// What a factory would be, against what it is: the lines of its files that differ, one sentence of what is set, and one
// button that does it. An act that is refused says why, and the others go on.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import { ConfirmPopover, useAction, useErrorText, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useMemo, useState } from "react";
import styles from "./code.module.css";
import type { Code } from "./code.ts";
import { actsFor, type FileChange, fileChanges, type Place } from "./code-apply.ts";
import { FACTORY_FILE } from "./code-files.ts";
import { messages } from "./messages.ts";
import { Told } from "./setup-notices.tsx";
import { SkillSetLink } from "./skill-set-link.tsx";
import { textDifference, withNames } from "./text-difference.ts";

export function CodeChange({
	from,
	to,
	same,
	press,
	ask,
	place,
	children,
}: {
	readonly from: Code;
	readonly to: Code;
	/** What it says where nothing differs. */
	readonly same: string;
	/** What the button says. */
	readonly press: string;
	/** What is asked before it is done; left out: nothing. */
	readonly ask: { readonly title: string; readonly text: string } | undefined;
	/** Left out for a reader, who only sees it. */
	readonly place: Place | undefined;
	readonly children?: ReactNode;
}) {
	const { t, locale } = useMessages(messages);
	const action = useAction(place?.may);
	const errorText = useErrorText();
	const [refused, setRefused] = useState<readonly string[]>([]);
	const acts = actsFor(from, to, { t });
	const whats = new Intl.ListFormat(locale).format(new Set(acts.map(({ what }) => what)));
	if (acts.length === 0)
		return (
			<Stack align="stretch" gap="medium">
				<Text role="status">{same}</Text>
				{children}
			</Stack>
		);
	const makeAll = (at: Place) =>
		action.run(async (ctx) => {
			const why: string[] = [];
			for (const { what, make } of acts)
				await make(at, ctx).catch((error: unknown) => why.push(`${what}: ${errorText(error)}`));
			setRefused(why);
		});
	return (
		<Stack align="stretch" gap="medium">
			<Lines from={from} to={to} />
			{children}
			{refused.map((why) => (
				<Told key={why} semantic="negative">
					{why}
				</Told>
			))}
			{place === undefined ? null : (
				<div className={styles.foot}>
					<Text>{t("changesWhat", whats)}</Text>
					{ask === undefined ? (
						<Button onClick={() => void makeAll(place)} pending={action.pending}>
							{press}
						</Button>
					) : (
						<ConfirmPopover
							act={press}
							onConfirm={async () => {
								await makeAll(place);
							}}
							text={ask.text}
							title={ask.title}
							trigger={<Button pending={action.pending}>{press}</Button>}
						/>
					)}
				</div>
			)}
		</Stack>
	);
}

function linesOf({ path, from, to }: FileChange) {
	const lines = textDifference(from, to);
	return path === FACTORY_FILE ? withNames(lines) : lines;
}

/** The lines that differ, file by file, and the way to what is new in a set of skills. */
function Lines({ from, to }: { readonly from: Code; readonly to: Code }) {
	const { t } = useMessages(messages);
	const files = useMemo(() => fileChanges(from, to), [from, to]);
	const commitOf = (repository: string) =>
		from.skillSets?.find((set) => set.repository === repository)?.commit ?? null;
	const sets = (to.skillSets ?? []).filter(({ repository, commit }) => commitOf(repository) !== commit);
	return (
		<ul className={styles.changes} data-factory-planned="">
			{files.map((file) => (
				<li className={styles.change} key={file.path}>
					<Text className={styles.what}>{file.path}</Text>
					<ul className={styles.lines}>
						{linesOf(file)
							.filter(({ kind }) => kind !== "same")
							.map(({ kind, text }, index) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: the same line may come twice, and the list is only shown.
								<li className={styles.line} key={index}>
									<span className={styles.mark}>{t(kind === "gone" ? "lineGone" : "lineNew")}</span>{" "}
									{kind === "gone" ? <del>{text}</del> : <ins>{text}</ins>}
								</li>
							))}
					</ul>
				</li>
			))}
			{sets.map(({ repository, commit }) => (
				<li className={styles.change} key={repository}>
					<Text className={styles.what}>{repository}</Text>
					<SkillSetLink from={commitOf(repository)} repository={repository} to={commit} />
				</li>
			))}
		</ul>
	);
}
