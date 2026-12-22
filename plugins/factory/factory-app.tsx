// The app Factory. With one factory it shows that one at once, in the view it has everywhere; with several the one
// opened last, else a short list; with none, how to make one.

import { type PathRow, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	type AppProps,
	Apps,
	ErrorLine,
	HostedView,
	Settings,
	useLinks,
	useRegistry,
	useWorkspace,
	type ViewRoute,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect } from "react";
import { IN_CODING } from "./app-links.ts";
import type { AppPart } from "./app-route.ts";
import { FactoriesSeen, type Factory, type Seen } from "./factories-seen.tsx";
import { Areas } from "./factory-areas.tsx";
import { FactoryList } from "./factory-list.tsx";
import { useLastFactory } from "./last-factory.ts";
import look from "./look.module.css";
import { NoFactory } from "./no-factory.tsx";
import styles from "./pages.module.css";

/** What the app reads of Pi: its id. */
const PI = ["info"] as const;

type Props = AppProps<AppPart> & { readonly seen: Seen };

/** A factory, or another thing that a link in it opened, such as a document. */
type Target = Extract<NonNullable<AppProps["focus"]>, { readonly kind: "thing" }>;

export function FactoryAppView(props: AppProps<AppPart>) {
	return <FactoriesSeen>{(seen) => <App {...props} seen={seen} />}</FactoriesSeen>;
}

function App({ root, focus, path, route, seen }: Props) {
	const at = path.at(-1);
	const stray = useStraySession(root === null ? undefined : at);
	const pi = usePi();
	const last = useLastFactory(seen.factories, at?.workspace);
	const opened = focus?.kind === "thing" ? focus : undefined;
	const shown = opened ?? lastOf(route, last);
	// Where a new chat starts and whose sessions show: the factory's place, else where the person came from, else Pi.
	const place = [shown, at].find((each) => each !== undefined)?.workspace ?? pi;
	if (stray) return null;
	return (
		<div className={`${look.look} ${look.ground} ${styles.app}`} data-factory-app={shown?.thing ?? "list"}>
			<Areas place={place} several={shown !== undefined && (seen.factories ?? []).length > 1} />
			{opened === undefined && route.value === "settings" ? (
				<PlaceSettings place={place} />
			) : (
				<Main pi={pi} route={route} seen={seen} shown={shown} />
			)}
		</div>
	);
}

/** The settings of the place the app is open at, once it is known. */
function PlaceSettings({ place }: { readonly place: WorkspaceId | undefined }) {
	return place === undefined ? null : <Settings key={place} target={{ kind: "workspace", workspace: place }} />;
}

/** Pi's own id, once it is known. */
function usePi(): WorkspaceId | undefined {
	const pi = useWorkspace(PI_WORKSPACE, PI);
	return pi.kind === "ready" ? pi.held.data.info.workspace : undefined;
}

/** The factory shown; without one all of them, or how to make the first. */
function Main({
	shown,
	route,
	seen: { factories, error },
	pi,
}: Pick<Props, "route" | "seen"> & { readonly shown: Target | undefined; readonly pi: WorkspaceId | undefined }) {
	if (shown !== undefined) return <Shown route={route} target={shown} />;
	if (error !== undefined) return <ErrorLine text={error} />;
	if (factories === undefined) return null;
	if (factories.length > 0) return <FactoryList factories={factories} />;
	return (
		<div className={styles.page}>
			<NoFactory pi={pi} />
		</div>
	);
}

/**
 * Sends a session on to the coding app, and says so: a factory's place opens with this app, and so would every session
 * in it.
 */
function useStraySession(at: PathRow | undefined): boolean {
	const links = useLinks();
	// Without the coding app the session would come right back here.
	const there = useRegistry(Apps)?.byId.has(CodingApp) === true;
	const session = there && at?.kind === SessionWorkspace.name ? at.workspace : undefined;
	useEffect(() => {
		if (session !== undefined) links.replace({ kind: "workspace", workspace: session }, IN_CODING);
	}, [session, links]);
	return session !== undefined;
}

/** The factory opened last, unless all of them were asked for. */
function lastOf(route: ViewRoute<AppPart>, factory: Factory | undefined): Target | undefined {
	return factory === undefined || route.value === "all"
		? undefined
		: { kind: "thing", workspace: factory.workspace, thing: factory.thing };
}

/** A factory in its own view, or its settings. */
function Shown({ target, route }: { readonly target: Target; readonly route: ViewRoute<AppPart> }) {
	if (route.value === "settings") return <Settings key={target.thing} target={target} />;
	return (
		<HostedView
			key={target.thing}
			onPiece={(piece, how) => (how === "push" ? route.go("factory", piece) : route.replace("factory", piece))}
			piece={route.value === "factory" ? route.inner : []}
			target={target}
		/>
	);
}
