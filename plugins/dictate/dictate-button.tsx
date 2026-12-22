// The composer's dictation button: a tap starts listening, each pause writes what was said into the message where the
// caret is, another tap stops. It never sends by itself; a send while it dictates waits for the last words
// (`send-guard.ts`). Dictating and sending silence what this page reads aloud (`voice.ts`).

import { IconButton, Text } from "@earendil-works/elanor-react";
import { type Command, useAction, useHeld, useKeyMatch, useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { DictationService } from "./contract.ts";
import { Dictation, type Phase, type Problem } from "./dictation.ts";
import { DictateIcon, StopIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { guardSends, type SendGuard } from "./send-guard.ts";
import { pageVoice } from "./voice.ts";

const NO_PARAMS = {};
const NO_READ = [] as const;
const LABEL = { idle: "start", starting: "starting", listening: "stop", finishing: "finishing" } as const;

/** What is said after a send. */
const NOTICE = { sent: undefined, incomplete: "notSent", unsent: "writtenNotSent" } as const;

// The composer's send commands, which the transcript plugin doesn't export: named by their ids, so the keys matched
// are the person's own.
const SEND: Command = { id: "pi.transcript.send", title: messages.message("stop") };
const QUEUE: Command = { id: "pi.transcript.queue", title: messages.message("stop") };
const SEND_OTHER: Command = { id: "pi.transcript.send-other", title: messages.message("stop") };

/** A dictation into this composer, with what it is doing and what went wrong; `button` says which composer that is. */
function useDictation({ where, insert }: Pick<ComposerButtonProps, "where" | "insert">) {
	const hold = useHeld(DictationService, NO_PARAMS, NO_READ);
	const service = hold.kind === "ready" ? hold.held : undefined;
	const { overlap: run } = useAction(service);
	const [phase, setPhase] = useState<Phase>("idle");
	const [problem, setProblem] = useState<Problem | "notSent" | "writtenNotSent">();
	const keys = { send: useKeyMatch(SEND), queue: useKeyMatch(QUEUE), other: useKeyMatch(SEND_OTHER) };
	const button = useRef<HTMLButtonElement>(null);
	const now = useRef({ insert, service, run, keys });
	useLayoutEffect(() => {
		now.current = { insert, service, run, keys };
	});
	const [dictation] = useState(
		() =>
			new Dictation({
				address: async () => {
					const { service: held, run: call } = now.current;
					if (held === undefined) throw new Error("not reachable yet");
					const answer = await call((ctx) => held.plain.address({}, ctx));
					if (answer.kind !== "done") throw new Error(answer.error);
					return answer.value.url;
				},
				onText: (text) => now.current.insert(`${text} `),
				onPhase: (next) => {
					// Nothing is read aloud meanwhile: the microphone would hear it.
					if (next === "idle") pageVoice.release(now);
					else pageVoice.hold(now);
					setPhase(next);
				},
				onProblem: setProblem,
			}),
	);
	// Another conversation in the same composer: what is being said, and a send that waits, belong to the one before.
	const conversation = `${where.session ?? ""}/${where.conversation ?? ""}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: run anew for each conversation.
	useEffect(() => {
		const composer = button.current?.closest<HTMLElement>("[data-composer]");
		const unguard = composer
			? guardSends(
					composer,
					guardOf(dictation, () => now.current.keys, setProblem),
				)
			: undefined;
		return () => {
			unguard?.();
			dictation.end();
		};
	}, [dictation, conversation]);
	return { button, dictation, phase, problem, isReachable: service !== undefined };
}

/** Holds sends back while `dictation` writes, and says what became of them. */
function guardOf(
	dictation: Dictation,
	keys: SendGuard["keys"],
	onNotice: (notice: (typeof NOTICE)[keyof typeof NOTICE]) => void,
): SendGuard {
	return {
		dictating: () => dictation.phase === "listening" || dictation.phase === "finishing",
		finish: () => dictation.finish(),
		keys,
		touch: () => matchMedia("(pointer: coarse)").matches,
		report: (outcome) => {
			if (outcome === "sent") pageVoice.hush();
			onNotice(NOTICE[outcome]);
		},
	};
}

export function DictateButton({ where, insert, focus }: ComposerButtonProps) {
	const { t } = useMessages(messages);
	const { button, dictation, phase, problem, isReachable } = useDictation({ where, insert });
	return (
		<>
			<IconButton
				ref={button}
				data-dictate={phase}
				aria-label={t(LABEL[phase])}
				aria-pressed={phase !== "idle"}
				// Until the service is reachable a tap would only fail.
				disabled={phase === "idle" && !isReachable}
				title={t(problem ?? LABEL[phase])}
				hierarchy={phase === "idle" ? "tertiary" : "primary"}
				onClick={() => {
					dictation.toggle();
					focus();
				}}
			>
				{phase === "idle" ? <DictateIcon /> : <StopIcon />}
			</IconButton>
			{problem === undefined ? null : <Text role="alert">{t(problem)}</Text>}
		</>
	);
}
