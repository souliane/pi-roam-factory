// How far a piece of work is: five places from found to merged, the present one marked and named.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { WorkItem, WorkState } from "./contract.ts";
import look from "./look.module.css";
import { messages } from "./messages.ts";
import { STEP_WORDS } from "./names.ts";
import { toneOf } from "./tones.ts";

/** Found, building, reviewing, merging, merged. */
const PLACES = [1, 2, 3, 4, 5] as const;

/** Where a pull request is in each state. What ended otherwise has no place. */
const PULL_AT: Readonly<Partial<Record<WorkState, number>>> = {
	built: 3,
	found: 3,
	asked: 3,
	reviewing: 3,
	"second-look": 3,
	findings: 3,
	fixing: 3,
	aside: 3,
	stuck: 3,
	ready: 4,
	"asked-to-merge": 4,
	merging: 4,
	merged: 5,
};

/** Where an issue, a ticket or the repair of the default branch is. */
const WORK_AT: Readonly<Partial<Record<WorkState, number>>> = {
	found: 1,
	asked: 1,
	building: 2,
	aside: 2,
	stuck: 2,
	// In a public repository it is reviewed and repaired before its pull request is there.
	built: 3,
	reviewing: 3,
	"second-look": 3,
	findings: 3,
	fixing: 3,
	proposed: 3,
	merged: 5,
};

export function WayLine({ item }: { readonly item: WorkItem }) {
	const { t } = useMessages(messages);
	const { kind, state } = item;
	const at = (kind === "pull" ? PULL_AT : WORK_AT)[state];
	if (at === undefined) return null;
	return (
		<div className={look.way} data-factory-way-at={at} data-tone={toneOf(item)}>
			<span aria-hidden="true" className={look.places}>
				{PLACES.map((place) => (
					<span className={look.place} data-is={placeIs(place, at)} key={place} />
				))}
			</span>
			<span>
				<span className={look.now}>
					{t(kind === "pull" && state === "found" ? "reviewNext" : STEP_WORDS[state].name)}
				</span>
				{t("stepOf", at, PLACES.length)}
			</span>
		</div>
	);
}

/** What is merged has every place behind it. */
function placeIs(place: number, at: number): "past" | "now" | "next" {
	if (place < at || at === PLACES.length) return "past";
	return place === at ? "now" : "next";
}
