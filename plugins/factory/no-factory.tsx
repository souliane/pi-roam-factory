// The app while there is no factory: what one does, and the one step that makes a place with a factory in it.

import { Button, EmptyState, Stack, Text } from "@earendil-works/elanor-react";
import { type KindName, mayMake, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { AddThing, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { FactoryKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { FactoryPlace } from "./place.ts";

/** What the reader may make in the Pi. */
const MAKES = ["makes"] as const;

export function NoFactory({ pi }: { readonly pi: WorkspaceId | undefined }) {
	const hold = useWorkspace(PI_WORKSPACE, MAKES);
	if (hold.kind === "loading") return null;
	const makes = hold.kind === "ready" ? hold.held.data.makes : [];
	const kind = [FactoryPlace, FactoryKind].find((each) => mayMake(makes, each));
	return <Beginning kind={kind?.name} pi={pi} />;
}

/** `kind`: what is made, a place with its factory where that is offered; `undefined`: the reader may make none. */
function Beginning({ kind, pi }: { readonly kind: KindName | undefined; readonly pi: WorkspaceId | undefined }) {
	const { t } = useMessages(messages);
	const [making, setMaking] = useState(false);
	return (
		<EmptyState.Root data-factory-none="">
			<EmptyState.Body>
				<EmptyState.Copy>
					<EmptyState.Title level={1}>{t("noFactory")}</EmptyState.Title>
					<Text>{t("noFactoryLine")}</Text>
					{kind === undefined ? <Text>{t("noFactoryReader")}</Text> : null}
				</EmptyState.Copy>
				{kind === undefined ? null : (
					<Stack align="center">
						<Button onClick={() => setMaking(true)}>{t("makeFactory")}</Button>
					</Stack>
				)}
			</EmptyState.Body>
			{pi !== undefined && kind !== undefined && making ? (
				<AddThing
					onAdded={() => setMaking(false)}
					onClose={() => setMaking(false)}
					opens
					start={{ kind }}
					workspace={pi}
				/>
			) : null}
		</EmptyState.Root>
	);
}
