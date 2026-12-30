// The loops of a place, for any page to draw: those of its list, or the ways to a first one, which makes the list.

import { idOf, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type Held, useMakeIn, useThing, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type Adder, adderOf } from "./access.ts";
import { type LoopsId, LoopsKind } from "./contract.ts";
import { useListsAt } from "./contract.web.ts";
import { LoopsList, type Saying } from "./loops-list.tsx";

/** What a list's page reads. */
export const LOOPS_READ = ["loops"] as const;

export function LoopsAtPlace({ workspace }: { readonly workspace: WorkspaceId }) {
	const lists = useListsAt(workspace);
	const [said, say] = useState<string>();
	if (lists === undefined) return null;
	const ids = lists.flatMap((row) => idOf(LoopsKind, row) ?? []);
	if (ids.length === 0) return <NoList said={said} say={say} workspace={workspace} />;
	// Said once, however many lists there are.
	return ids.map((list, place) => (
		<OneList say={say} said={place === 0 ? said : undefined} key={list} list={list} workspace={workspace} />
	));
}

type Place = Saying & { readonly workspace: WorkspaceId };

function OneList({ list, ...place }: Place & { readonly list: LoopsId }) {
	const hold = useThing(LoopsKind, place.workspace, list, LOOPS_READ);
	return hold.kind === "ready" ? <HeldList {...place} held={hold.held} /> : null;
}

type HeldLoops = Held<typeof LoopsKind.contract, typeof LOOPS_READ>;

/** A list of loops as its reader holds it, on a place's page and in the list's own view. */
export function HeldList({ held: { data, can }, ...place }: Place & { readonly held: HeldLoops }) {
	return (
		<LoopsList
			{...place}
			adder={adderOf(can.configure)}
			loops={data.loops}
			may={can.switch}
			mayConfigure={can.configure}
		/>
	);
}

const MAKES = ["makes"] as const;

function NoList({ workspace, ...saying }: Place) {
	const hold = useWorkspace(workspace, MAKES);
	const makeIn = useMakeIn();
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	const adder: Adder | undefined = mayMake(held.data.makes, LoopsKind)
		? {
				owner: held,
				add: (loop, ctx) => makeIn(workspace, LoopsKind, { name: "Loops", input: { loops: [loop] } }, ctx),
			}
		: undefined;
	return (
		<LoopsList
			{...saying}
			adder={adder}
			loops={NONE}
			may={undefined}
			mayConfigure={undefined}
			workspace={workspace}
		/>
	);
}

const NONE = [] as const;
