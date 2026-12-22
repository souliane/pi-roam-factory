// Several factories, each with its figures: those with something waiting first, the others by name.

import {
	ChoiceRow,
	PublishedWithChangesIcon,
	RowList,
	useHeldEach,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { FactoryKind, type FactorySummary } from "./contract.ts";
import type { Factory } from "./factories-seen.tsx";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

const FIGURES = ["figures"] as const;

export function FactoryList({ factories }: { readonly factories: readonly Factory[] }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const params = useMemo(() => factories.map(({ workspace, thing }) => ({ workspace, thing })), [factories]);
	const held = useHeldEach(FactoryKind.contract, params, FIGURES);
	const rows = factories
		.map((factory, index) => {
			const hold = held[index];
			return { ...factory, figures: hold?.kind === "ready" ? hold.held.data.figures : undefined };
		})
		.sort((a, b) => (b.figures?.waiting ?? 0) - (a.figures?.waiting ?? 0));
	const inWords = ({ waiting, working, failing }: FactorySummary) =>
		[
			t("waitingCount", waiting),
			...(working === 0 ? [] : [t("workingCount", working)]),
			...(failing === 0 ? [] : [t("failingCount", failing)]),
		].join(" ");
	return (
		<div className={styles.page}>
			<RowList>
				{rows.map(({ thing, workspace, name, figures }) => (
					<ChoiceRow
						data={{ "data-factory-listed": thing }}
						description={figures === undefined ? undefined : inWords(figures)}
						href={links.href({ kind: "thing", workspace, thing })}
						Icon={PublishedWithChangesIcon}
						key={thing}
						name={name}
					/>
				))}
			</RowList>
		</div>
	);
}
