// The factories the reader sees anywhere in this Pi. An owner reads them in one list; anybody else, whom Pi Roam gives
// no list of things over all places, place by place where they have a role.

import { compareNames, PI_WORKSPACE, type ThingId, ThingsList, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeldEach, useMe, useRolePlaces, useSelection } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useMemo } from "react";
import { FactoryKind } from "./contract.ts";
import { Factories } from "./factories.ts";

export type Factory = { readonly thing: ThingId; readonly workspace: WorkspaceId; readonly name: string };

/** The factories by name; `undefined` while they load; `error`: why they can't be read. */
export type Seen = { readonly factories: readonly Factory[] | undefined; readonly error?: string | undefined };

type Children = { readonly children: (seen: Seen) => ReactNode };

const LOADING: Seen = { factories: undefined };

export function FactoriesSeen(props: Children) {
	const me = useMe();
	if (me === undefined) return props.children(LOADING);
	return me.kind === "person" && me.owner ? <OwnersFactories {...props} /> : <MembersFactories {...props} />;
}

function OwnersFactories({ children }: Children) {
	const listed = useSelection(Factories, { workspace: PI_WORKSPACE });
	const seen = useMemo((): Seen => {
		switch (listed.kind) {
			case "loading":
				return LOADING;
			case "unavailable":
				return { factories: [], error: listed.why };
			case "failed":
				return { factories: undefined, error: listed.error };
			case "ready":
				return {
					factories: listed.rows.map(({ row, parent, name }) => ({ thing: row, workspace: parent, name })),
				};
		}
	}, [listed]);
	return children(seen);
}

const PLACES = { containers: true } as const;
const LIST = ["list"] as const;

function MembersFactories({ children }: Children) {
	const places = useRolePlaces(PI_WORKSPACE, PLACES);
	const workspaces = useMemo(
		() => (places.kind === "ready" ? places.rows.map(({ workspace }) => workspace) : []),
		[places],
	);
	const lists = useHeldEach(
		ThingsList,
		useMemo(
			() => workspaces.map((workspace) => ({ workspace, kind: FactoryKind.name, from: "here" as const })),
			[workspaces],
		),
		LIST,
	);
	const seen = useMemo((): Seen => {
		if (places.kind === "loading") return LOADING;
		if (places.kind === "failed") return { factories: undefined, error: places.error };
		// A person with a role nowhere sees no factory.
		if (places.kind === "unavailable") return { factories: [] };
		if (lists.some(({ kind }) => kind === "loading")) return LOADING;
		const factories = lists.flatMap((hold, index) => {
			const workspace = workspaces[index];
			if (hold.kind !== "ready" || workspace === undefined) return [];
			return hold.held.data.list.rows.map(({ thing, name }) => ({ thing, workspace, name }));
		});
		return { factories: factories.sort(compareNames) };
	}, [places, lists, workspaces]);
	return children(seen);
}
