// The way to what a set of skills says at a commit, or to what is new in it: a person looks before saying yes, since it
// steers the agents.

import { Link } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { Change } from "./code-change.ts";
import { messages } from "./messages.ts";

type Move = { readonly repository: string; readonly from: string | null; readonly to: string | null };

/** To the changes `from` one commit `to` another; without one of them, to the set at the other. */
export function SkillSetLink({ repository, from, to }: Move) {
	const { t } = useMessages(messages);
	const isMove = from !== null && to !== null && from !== to;
	const path = isMove ? `compare/${from}...${to}` : `tree/${to ?? from}`;
	return (
		<Link href={`https://github.com/${repository}/${path}`} rel="noopener noreferrer" target="_blank">
			{t(isMove ? "skillSetCompare" : "skillSetSee")}
		</Link>
	);
}

/** The same for a change of a set, wherever a person is asked about it; nothing for any other change. */
export function ChangeLink({ change }: { readonly change: Change }) {
	return change.kind === "skill-set" ? <SkillSetLink {...change} /> : null;
}
