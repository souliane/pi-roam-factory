// A settings row with a text typed in place, saved as it is left or with Enter; Escape takes the edit back. A refused
// text stays to be corrected, with the reason under it.

import { Input } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { type Owned, useAction, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { RowError } from "../shared/row-error.tsx";
import styles from "./shared.module.css";

export function SavedField({
	label,
	description,
	value,
	owner,
	problem,
	save,
	isWide = false,
	isSecret = false,
}: {
	readonly label: string;
	readonly description: string;
	readonly value: string;
	/** The held object the save belongs to. */
	readonly owner: Owned;
	/** Why a text can't be saved, `undefined` when it can. */
	readonly problem?: (text: string) => string | undefined;
	readonly save: (text: string, ctx: Context) => Promise<unknown>;
	/** On a line of its own, for a longer text such as the name of a repository. */
	readonly isWide?: boolean;
	/** Not to be read by who looks on. */
	readonly isSecret?: boolean;
}) {
	const action = useAction(owner);
	const [draft, setDraft] = useState<string>();
	const wrong = draft === undefined ? undefined : problem?.(draft.trim());
	const keep = async () => {
		if (draft === undefined || action.pending || wrong !== undefined) return;
		const next = draft.trim();
		if (next === value) return setDraft(undefined);
		const saved = await action.run((ctx) => save(next, ctx));
		if (saved.kind === "done") setDraft((now) => (now === draft ? undefined : now));
	};
	const input = (
		<Input
			aria-invalid={wrong !== undefined || action.error !== undefined}
			aria-label={label}
			autoComplete={isSecret ? "new-password" : "off"}
			className={styles.field}
			onBlur={() => void keep()}
			onKeyDown={(event) => {
				if (event.key === "Enter" && !event.nativeEvent.isComposing) void keep();
				if (event.key !== "Escape" || draft === undefined) return;
				event.stopPropagation();
				setDraft(undefined);
			}}
			onValueChange={setDraft}
			readOnly={action.pending}
			type={isSecret ? "password" : "text"}
			value={draft ?? value}
		/>
	);
	return (
		<>
			{isWide ? (
				<>
					<ValueRow description={description} label={label} />
					<li className={styles.below}>{input}</li>
				</>
			) : (
				<ValueRow control={input} description={description} label={label} />
			)}
			<RowError text={wrong ?? action.error} />
		</>
	);
}
