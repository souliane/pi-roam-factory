// The loops of a place, for any page to draw: those of its list, or the ways to a first one, which makes the list.

import { idOf, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMakeIn, useThing, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { type Adder, adderOf } from "./access.ts";
import { type LoopsId, LoopsKind } from "./contract.ts";
import { useListsAt } from "./contract.web.ts";
import { LoopsList } from "./loops-list.tsx";

/** What a list's page reads. */
export const LOOPS_READ = ["loops"] as const;

export function LoopsAtPlace({ workspace }: { readonly workspace: WorkspaceId }) {
	const lists = useListsAt(workspace);
	if (lists === undefined) return null;
	const ids = lists.flatMap((row) => idOf(LoopsKind, row) ?? []);
	if (ids.length === 0) return <NoList workspace={workspace} />;
	return ids.map((list) => <OneList key={list} list={list} workspace={workspace} />);
}

function OneList({ list, workspace }: { readonly list: LoopsId; readonly workspace: WorkspaceId }) {
	const hold = useThing(LoopsKind, workspace, list, LOOPS_READ);
	if (hold.kind !== "ready") return null;
	const { data, can } = hold.held;
	return (
		<LoopsList
			adder={adderOf(can.configure)}
			loops={data.loops}
			may={can.switch}
			mayConfigure={can.configure}
			workspace={workspace}
		/>
	);
}

const MAKES = ["makes"] as const;

function NoList({ workspace }: { readonly workspace: WorkspaceId }) {
	const hold = useWorkspace(workspace, MAKES);
	const makeIn = useMakeIn();
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	const adder: Adder | undefined = mayMake(held.data.makes, LoopsKind)
		? {
				owner: held,
				add: async (loop, ctx) => {
					await makeIn(workspace, LoopsKind, { name: "Loops", input: { loops: [loop] } }, ctx);
					return undefined;
				},
			}
		: undefined;
	return <LoopsList adder={adder} loops={NONE} may={undefined} mayConfigure={undefined} workspace={workspace} />;
}

const NONE = [] as const;
