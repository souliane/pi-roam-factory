// Write a ticket: one task for several repositories at once. What is typed survives closing the sheet, until it starts.

import {
	Button,
	Checkbox,
	Field,
	Fieldset,
	Input,
	Radio,
	SelectionControlAndLabel,
	Stack,
	Text,
	TextArea,
} from "@earendil-works/elanor-react";
import {
	EditSquareIcon,
	ErrorLine,
	type Held,
	SheetFrame,
	useAction,
	useMessages,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import type { MayWrite } from "./access.ts";
import type { FactoryKind, Repository, NewTicket as Ticket } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

const SHEET = "ticket";
const LONGEST_TITLE = 200;
const LONGEST_TEXT = 20_000;

type Where = "all" | "public" | "chosen";
type Draft = {
	readonly title: string;
	readonly text: string;
	readonly where: Where;
	readonly chosen: readonly string[];
	readonly asItIs: boolean;
};

/** Nothing chosen for the person: a press on Start alone never reaches every repository. */
const EMPTY: Draft = { title: "", text: "", where: "chosen", chosen: [], asItIs: false };

/** What a ticket's form needs to know and be allowed. */
type TicketFor = {
	readonly repositories: readonly Repository[];
	/** How many agents work at once. */
	readonly agents: number;
	readonly codingOn: boolean;
	/** Whether a ticket is looked at before it is built. */
	readonly checks: boolean;
	readonly may: MayWrite;
};

/** What `ticketFor` reads. */
export const TICKET_READ = ["settings", "loops", "repositories"] as const;

/** The form's part of a held factory; `undefined`: the reader may write none, or there is no repository for one. */
export function ticketFor({
	data: { settings, loops, repositories },
	can: { write },
}: Pick<Held<typeof FactoryKind.contract, typeof TICKET_READ>, "data" | "can">): TicketFor | undefined {
	if (write === undefined || repositories.length === 0) return undefined;
	const codingOn = loops.some(({ loop, on }) => loop === "code" && on);
	return { repositories, agents: settings.agents, checks: settings.check, codingOn, may: write };
}

export function NewTicket({ ticket }: { readonly ticket: TicketFor }) {
	const { t } = useMessages(messages);
	const sheet = useTicketSheet(ticket, t("writeTicket"));
	return (
		<Stack align="start">
			<Button hierarchy="secondary" iconStart={<EditSquareIcon />} onClick={sheet.open}>
				{t("writeTicket")}
			</Button>
			{sheet.shown}
		</Stack>
	);
}

/** The form in a sheet: `open` opens it, `shown` is drawn where the caller is. */
export function useTicketSheet(
	ticket: TicketFor | undefined,
	title: string,
): { readonly open: () => void; readonly shown: ReactNode } {
	const sheet = useSheet();
	const [draft, setDraft] = useState(EMPTY);
	const started = () => {
		setDraft(EMPTY);
		if (sheet.isOpen(SHEET)) sheet.close();
	};
	return {
		open: () => sheet.open(SHEET),
		shown:
			ticket !== undefined && sheet.isOpen(SHEET) ? (
				<SheetFrame onClose={sheet.close} title={title}>
					<Form {...ticket} draft={draft} onStarted={started} setDraft={setDraft} />
				</SheetFrame>
			) : null,
	};
}

function Form({
	repositories,
	agents,
	checks,
	codingOn,
	may,
	draft,
	setDraft,
	onStarted,
}: TicketFor & {
	readonly draft: Draft;
	readonly setDraft: (draft: Draft) => void;
	readonly onStarted: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const change = (part: Partial<Draft>) => setDraft({ ...draft, ...part });
	const targets = targetsOf(draft, repositories);
	const missing = missingFrom(draft, targets.count);
	const start = async () => {
		const result = await action.run((ctx) =>
			may.createTicket(
				{
					title: draft.title.trim(),
					text: draft.text.trim(),
					repositories: targets.repositories,
					...(checks && draft.asItIs ? { asItIs: true } : {}),
				},
				ctx,
			),
		);
		if (result.kind === "done") onStarted();
	};
	return (
		<Stack align="stretch" data-factory-new-ticket="" gap="medium">
			<Text className={styles.quiet}>{t("ticketLine")}</Text>
			<Field.Root>
				<Field.Label>{t("ticketTitle")}</Field.Label>
				<Input
					maxLength={LONGEST_TITLE}
					onValueChange={(title: string) => change({ title })}
					placeholder={t("ticketTitleExample")}
					value={draft.title}
				/>
			</Field.Root>
			<Field.Root>
				<Field.Label>{t("ticketText")}</Field.Label>
				<TextArea onValueChange={(text: string) => change({ text })} rows={8} value={draft.text} />
			</Field.Root>
			{repositories.length === 1 ? null : <WhereChoice change={change} draft={draft} repositories={repositories} />}
			{checks ? (
				<SelectionControlAndLabel
					control={
						<Checkbox.Root checked={draft.asItIs} onCheckedChange={(asItIs: boolean) => change({ asItIs })}>
							<Checkbox.Indicator />
						</Checkbox.Root>
					}
				>
					{t("ticketAsItIs")}
				</SelectionControlAndLabel>
			) : null}
			<Text className={styles.quiet}>{t("ticketPrivate")}</Text>
			{codingOn ? null : <Text>{t("ticketCodingOff")}</Text>}
			<ErrorLine text={action.error} />
			<Text className={styles.quiet} role="status">
				{missing === undefined ? t("ticketStarts", targets.count, agents) : t(missing)}
			</Text>
			<Stack align="end">
				<Button disabled={missing !== undefined} onClick={() => void start()} pending={action.pending}>
					{t("ticketSend")}
				</Button>
			</Stack>
		</Stack>
	);
}

/** What still keeps a ticket from starting. */
function missingFrom({ title, text }: Draft, targets: number) {
	if (title.trim() === "" || text.trim() === "") return "ticketMissing";
	if (text.length > LONGEST_TEXT) return "ticketTooLong";
	return targets === 0 ? "ticketNoneChosen" : undefined;
}

/** Where the ticket goes: what is sent, and how many repositories that is. */
function targetsOf(
	{ where, chosen }: Draft,
	repositories: readonly Repository[],
): { readonly repositories: Ticket["repositories"]; readonly count: number } {
	const [only] = repositories;
	if (repositories.length === 1 && only !== undefined) return { repositories: [only.repository], count: 1 };
	if (where === "all") return { repositories: "all", count: repositories.length };
	if (where === "public") return { repositories: "public", count: repositories.filter((each) => each.public).length };
	const named = repositories.map((each) => each.repository).filter((name) => chosen.includes(name));
	return { repositories: named, count: named.length };
}

function WhereChoice({
	repositories,
	draft,
	change,
}: {
	readonly repositories: readonly Repository[];
	readonly draft: Draft;
	readonly change: (part: Partial<Draft>) => void;
}) {
	const { t } = useMessages(messages);
	const publicOnes = repositories.filter((each) => each.public).length;
	const choices: readonly { readonly where: Where; readonly label: string }[] = [
		{ where: "all", label: t("ticketAll", repositories.length) },
		...(publicOnes === 0 ? [] : [{ where: "public" as const, label: t("ticketPublic", publicOnes) }]),
		{ where: "chosen", label: t("ticketChosen") },
	];
	const { chosen, where } = draft;
	return (
		<Fieldset.Root>
			<Fieldset.Legend>{t("ticketWhere")}</Fieldset.Legend>
			<Radio.Group
				aria-label={t("ticketWhere")}
				onValueChange={(next: Where) => change({ where: next })}
				value={where}
			>
				<Stack align="stretch" gap="small">
					{choices.map((choice) => (
						<SelectionControlAndLabel
							control={
								<Radio.Root value={choice.where}>
									<Radio.Indicator />
								</Radio.Root>
							}
							key={choice.where}
						>
							{choice.label}
						</SelectionControlAndLabel>
					))}
				</Stack>
			</Radio.Group>
			{where !== "chosen" ? null : (
				<Stack align="stretch" className={styles.radios} gap="small">
					{repositories.map(({ repository }) => (
						<SelectionControlAndLabel
							control={
								<Checkbox.Root
									checked={chosen.includes(repository)}
									onCheckedChange={(on: boolean) =>
										change({
											chosen: on ? [...chosen, repository] : chosen.filter((name) => name !== repository),
										})
									}
								>
									<Checkbox.Indicator />
								</Checkbox.Root>
							}
							key={repository}
						>
							{repository}
						</SelectionControlAndLabel>
					))}
				</Stack>
			)}
		</Fieldset.Root>
	);
}
