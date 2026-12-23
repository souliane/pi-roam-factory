// Two commands for wherever a person is in Pi: write a ticket, and pause the factory. They are about the factory used
// last on this device, and there only for who may do it. A pick closes the command menu before it runs, so each opens
// its sheet from here.

import type { FacetSelf } from "@earendil-works/pi-roam/v1";
import {
	type Command,
	ConfirmSheet,
	command,
	EditSquareIcon,
	type Held,
	PublishedWithChangesIcon,
	pageHold,
	useCommand,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { MaySwitch } from "./access.ts";
import { FactoryKind } from "./contract.ts";
import { FactoriesSeen, type Factory, type Seen } from "./factories-seen.tsx";
import { useLastFactory } from "./last-factory.ts";
import { messages } from "./messages.ts";
import { TICKET_READ, ticketFor, useTicketSheet } from "./new-ticket.tsx";
import { factoryPlugin } from "./plugin.ts";

const WriteTicket: Command = {
	id: factoryPlugin.id("write-ticket"),
	title: messages.message("commandTicket"),
	icon: EditSquareIcon,
};

const PauseAll: Command = {
	id: factoryPlugin.id("pause-all"),
	title: messages.message("commandPause"),
	icon: PublishedWithChangesIcon,
};

/** Declares both, and keeps them ready for the page's life. */
export function factoryCommands(self: FacetSelf): void {
	command(self, WriteTicket);
	command(self, PauseAll);
	pageHold(self, FactoryCommandsHold);
}

function FactoryCommandsHold() {
	return <FactoriesSeen>{(seen) => <OfLastFactory {...seen} />}</FactoriesSeen>;
}

function OfLastFactory({ factories }: Seen) {
	const factory = useLastFactory(factories);
	return factory === undefined ? null : <OfFactory factory={factory} key={factory.thing} />;
}

const READ = [...TICKET_READ, "preset"] as const;

function OfFactory({ factory: { workspace, thing, name } }: { readonly factory: Factory }) {
	const hold = useHeld(FactoryKind.contract, { workspace, thing }, READ);
	return hold.kind === "ready" ? <Handlers held={hold.held} name={name} /> : null;
}

function Handlers({
	held,
	name,
}: {
	readonly held: Held<typeof FactoryKind.contract, typeof READ>;
	readonly name: string;
}) {
	const { t } = useMessages(messages);
	const [pausing, setPausing] = useState(false);
	const ticket = ticketFor(held);
	const ticketSheet = useTicketSheet(ticket, t("writeTicketIn", name));
	const may = held.data.preset === "off" ? undefined : held.can.switch;
	useCommand(WriteTicket, ticket === undefined ? undefined : ticketSheet.open);
	useCommand(PauseAll, may === undefined ? undefined : () => setPausing(true));
	return (
		<>
			{ticketSheet.shown}
			{pausing && may !== undefined ? <Pause may={may} name={name} onClose={() => setPausing(false)} /> : null}
		</>
	);
}

function Pause({
	may,
	name,
	onClose,
}: {
	readonly may: MaySwitch;
	readonly name: string;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	return (
		<ConfirmSheet
			act={t("pause")}
			danger={false}
			onClose={onClose}
			onConfirm={(ctx) => may.choosePreset({ preset: "off" }, ctx)}
			text={t("presetOffLine")}
			title={t("pauseAsk", name)}
		/>
	);
}
