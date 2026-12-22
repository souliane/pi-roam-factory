// The composer's reading button: a tap turns reading aloud on, another off. While it is on, each new answer of the
// session's main agent is read on the page the person used last; what goes wrong is said beside the button.

import { IconButton, Text } from "@earendil-works/elanor-react";
import { type SessionId, uuidv7 } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import {
	type RefObject,
	useEffect,
	useEffectEvent,
	useLayoutEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { DictationService, type Manner } from "./contract.ts";
import { SpeakerIcon, StopIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { ReadAloud, ReadingLanguage, ReadingSpeed, ReadingVoice, ShowReading } from "./preferences.ts";
import { Reading, type ReadingProblem } from "./reading.ts";
import { pageVoice } from "./voice.ts";

const NO_PARAMS = {};
const READER = ["reader"] as const;
const VIEW = ["view"] as const;
const LABEL = { off: "read", waiting: "readWaiting", on: "readOn", reading: "reading" } as const;
const HIERARCHY = { off: "tertiary", waiting: "tertiary", on: "secondary", reading: "primary" } as const;

/** This page, among the person's others. */
const PAGE = uuidv7();

type Conversation = { readonly session: SessionId; readonly conversation: ConversationKey };

export function ReadButton({ where: { session, conversation }, focus }: Pick<ComposerButtonProps, "where" | "focus">) {
	const [shown] = usePreference(ShowReading);
	if (!shown) return null;
	if (session === undefined || conversation === undefined) return <Control focus={focus} />;
	return <MainOnly focus={focus} of={{ session, conversation }} />;
}

/** The button in the main conversation alone: a subagent's answers are not read. */
function MainOnly({ of, focus }: { readonly of: Conversation; readonly focus: () => void }) {
	const main = useMainConversation(of.session);
	if (main.kind === "ready" && main.main !== of.conversation) return null;
	return (
		<Control focus={focus} key={`${of.session}/${of.conversation}`} of={main.kind === "ready" ? of : undefined} />
	);
}

/** Whether this page is the one that reads for the person; `take` makes it so. */
function useThisPage() {
	const hold = useHeld(DictationService, NO_PARAMS, READER);
	const service = hold.kind === "ready" ? hold.held : undefined;
	const { overlap: run, error } = useAction(service);
	const unlocked = useSyncExternalStore(pageVoice.subscribe, () => pageVoice.unlocked);
	const here = service?.data.reader === PAGE;
	/** In a press: browsers let a page sound only then. */
	const take = () => {
		pageVoice.unlock();
		if (service !== undefined && !here) void run((ctx) => service.plain.readHere({ page: PAGE }, ctx));
	};
	return { service, run, error, take, isReader: here && unlocked };
}

type ThisPage = ReturnType<typeof useThisPage>;

/** Reads `of`'s answers aloud while it is followed; `busy` while something is heard. */
function useReading({ service, run }: ThisPage, of: Conversation | undefined) {
	const [voice] = usePreference(ReadingVoice);
	const [language] = usePreference(ReadingLanguage);
	const [speed] = usePreference(ReadingSpeed);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<ReadingProblem>();
	const manner: Manner = { voice, language, speed };
	const now = useRef({ manner, run, service, of });
	useLayoutEffect(() => {
		now.current = { manner, run, service, of };
	});
	const [reading] = useState(
		() =>
			new Reading({
				voice: pageVoice,
				address: async () => {
					const { service: held, run: call, of: read } = now.current;
					if (held === undefined || read === undefined) throw new Error("not reachable yet");
					const answer = await call((ctx) => held.plain.speakAddress({ session: read.session }, ctx));
					if (answer.kind !== "done") throw new Error("no address");
					return answer.value.url;
				},
				manner: () => now.current.manner,
				onReading: setBusy,
				onProblem: setProblem,
			}),
	);
	useEffect(() => pageVoice.onHush(() => reading.stop()), [reading]);
	return { reading, busy, problem, setProblem };
}

/** Calls `used` at each press in the message box around `button`, while `on`: that is the page the person is at. */
function useBoxUsed(button: RefObject<HTMLElement | null>, on: boolean, used: () => void): void {
	const pressed = useEffectEvent(() => {
		if (on) used();
	});
	useEffect(() => {
		const composer = button.current?.closest<HTMLElement>("[data-composer]");
		const listening = new AbortController();
		for (const press of ["click", "keydown"])
			composer?.addEventListener(press, () => pressed(), { capture: true, signal: listening.signal });
		return () => listening.abort();
	}, [button]);
}

function stateOf(on: boolean, isReader: boolean, busy: boolean): keyof typeof LABEL {
	if (!on) return "off";
	if (!isReader) return "waiting";
	return busy ? "reading" : "on";
}

function Control({ of, focus }: { readonly of?: Conversation | undefined; readonly focus: () => void }) {
	const { t } = useMessages(messages);
	const page = useThisPage();
	const { service, run, take } = page;
	const { reading, busy, problem, setProblem } = useReading(page, of);
	const [on, setOn] = usePreference(ReadAloud);
	const button = useRef<HTMLButtonElement>(null);
	useBoxUsed(button, on, take);
	const state = stateOf(on, page.isReader, busy);
	const toggle = () => {
		setProblem(undefined);
		if (state === "off" || state === "waiting") take();
		else pageVoice.close();
		// It waited for a press alone.
		if (state === "waiting") return;
		void run(async (ctx) => {
			await setOn(state === "off", ctx);
			if (state === "off" && (await service?.plain.voices({}, ctx)) === null) setProblem("notReached");
		});
	};
	const failure = problem === undefined ? page.error : t(problem);
	return (
		<>
			<IconButton
				ref={button}
				data-read={state}
				aria-label={t(LABEL[state])}
				aria-pressed={on}
				// Until the service is reachable a tap would only fail.
				disabled={!on && service === undefined}
				title={failure ?? t(LABEL[state])}
				hierarchy={HIERARCHY[state]}
				onClick={() => {
					toggle();
					focus();
				}}
			>
				{state === "reading" ? <StopIcon /> : <SpeakerIcon on={on} />}
			</IconButton>
			{of !== undefined && (state === "on" || state === "reading") ? <Follow of={of} reading={reading} /> : null}
			{failure === undefined ? null : <Text role="alert">{failure}</Text>}
		</>
	);
}

/** Has `reading` follow the conversation while mounted: apart, as it renders with every word of an answer. */
function Follow({ of, reading }: { readonly of: Conversation; readonly reading: Reading }) {
	const hold = useHeld(AgentConversation, of, VIEW);
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: the conversation's view comes as plain JSON; this is its shape
	const view = hold.kind === "ready" ? (hold.held.data.view as ConversationView | null) : null;
	useEffect(() => {
		if (view !== null) reading.follow(view);
	}, [reading, view]);
	useEffect(() => () => reading.end(), [reading]);
	return null;
}
