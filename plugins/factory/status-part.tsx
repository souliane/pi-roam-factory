// The factories' part of the status line, the plugin Status: over all of them, what is at work, what waits for a person and
// what failed.

import { Link, Stack, Text } from "@earendil-works/elanor-react";
import type { MessagesOf, Translator } from "@earendil-works/pi-roam/v1";
import { useHeldEach, useLinks, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useMemo } from "react";
import type { Figure, Said, StatusPart } from "../status/contract.web.ts";
import { FactoryKind, type FactorySummary, type Pause } from "./contract.ts";
import { FactoriesSeen, type Factory } from "./factories-seen.tsx";
import { messages } from "./messages.ts";
import { PauseNotice } from "./setup-notices.tsx";

type Props = { readonly now: number; readonly children: (said: Said) => ReactNode };

type Standing = { readonly factory: Factory; readonly figures: FactorySummary; readonly pause: Pause | null };

const NOTHING: Said = { figures: [] };
const READ = ["figures", "pause"] as const;
const NO_FACTORIES: readonly Factory[] = [];

function FactoriesInStatus(props: Props) {
	return <FactoriesSeen>{({ factories = NO_FACTORIES }) => <Held {...props} factories={factories} />}</FactoriesSeen>;
}

function Held({ factories, now, children }: Props & { readonly factories: readonly Factory[] }) {
	const { t } = useMessages(messages);
	const params = useMemo(() => factories.map(({ workspace, thing }) => ({ workspace, thing })), [factories]);
	const holds = useHeldEach(FactoryKind.contract, params, READ);
	const all = factories.flatMap((factory, index): Standing[] => {
		const hold = holds[index];
		if (hold?.kind !== "ready") return [];
		const { figures, pause } = hold.held.data;
		return [{ factory, figures, pause: pausedAt(pause, now) }];
	});
	if (all.length === 0) return children(NOTHING);
	return children({ figures: figuresOf(all, t), details: (leave) => <Factories all={all} leave={leave} /> });
}

/** The factories' part of the line. */
export const FACTORY_PART: StatusPart = { name: "souliane.factory.work", order: 50, component: FactoriesInStatus };

/** Puts something into words in the reader's language. */
type Say = Translator<(typeof messages)["namespace"], MessagesOf<typeof messages>>;

function figuresOf(all: readonly Omit<Standing, "factory">[], t: Say): readonly Figure[] {
	const sum = (figure: keyof FactorySummary) => all.reduce((so, { figures }) => so + figures[figure], 0);
	const [working, waiting, failing] = [sum("working"), sum("waiting"), sum("failing")];
	return [
		{ key: "working", tone: "calm", words: t("statusAtWork", working) },
		...(all.some(({ pause }) => pause !== null)
			? [{ key: "paused", tone: "tight", words: t("statusPaused") } as const]
			: []),
		...(waiting === 0 ? [] : [{ key: "waiting", tone: "tight", words: t("statusForYou", waiting) } as const]),
		...(failing === 0 ? [] : [{ key: "failing", tone: "wrong", words: t("statusFailing", failing) } as const]),
	];
}

/** Until when a pause holds, if it still does. */
function pausedAt(pause: Pause | null, now: number): Pause | null {
	return pause === null || (pause.until !== null && pause.until <= now) ? null : pause;
}

function Factories({ all, leave }: { readonly all: readonly Standing[]; readonly leave: () => void }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<section aria-label={t("statusWork")} data-factory-in-status="">
			<Stack align="stretch" gap="medium">
				{all.map(({ factory: { thing, workspace, name }, ...standing }) => (
					<Stack align="stretch" gap="xxSmall" key={thing}>
						<Link href={links.href({ kind: "thing", workspace, thing })} onClick={leave}>
							{name}
						</Link>
						<Text>
							{figuresOf([standing], t)
								.map(({ words }) => words)
								.join(" · ")}
						</Text>
						{standing.pause === null ? null : <PauseNotice pause={standing.pause} />}
					</Stack>
				))}
			</Stack>
		</section>
	);
}
