// Reading aloud in the person's own settings: whether its button shows, the voice, its language and its speed, and a
// sample of them to play. While no speech server answers, one line says how to get one, and nothing else shows.

import { Text } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { ActionRow, PickRow, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type PreferenceControlProps, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { type ReactNode, useState } from "react";
import { OnSwitch } from "../shared/on-switch.tsx";
import { RowError } from "../shared/row-error.tsx";
import { DictationService, type Voices } from "./contract.ts";
import { PlayIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { ReadingLanguage, ReadingSpeed, ReadingVoice, ShowReading } from "./preferences.ts";
import { useVoices } from "./speech-server.ts";
import { pageVoice } from "./voice.ts";

const NO_PARAMS = {};
const NO_READ = [] as const;
const SPEEDS = [0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/** The value of a choice left to the speech service. */
const SERVERS = "";

type RowProps = PreferenceControlProps & { readonly voices: Voices };

/** `Row` while a speech server answers, else nothing. */
function served(Row: (props: RowProps) => ReactNode) {
	return function Served(props: PreferenceControlProps) {
		const voices = useVoices();
		return voices ? <Row {...props} voices={voices} /> : null;
	};
}

export const VoiceRow = served(Voice);
export const LanguageRow = served(Language);
export const SpeedRow = served(Speed);

/** The first of the rows: without a speech server it says how to get one. */
export function ShowReadingRow({ label, description }: PreferenceControlProps) {
	const { t } = useMessages(messages);
	const voices = useVoices();
	const [shown, setShown] = usePreference(ShowReading);
	if (voices === undefined) return null;
	if (voices !== null) return <OnSwitch line={description} name={label} on={shown} turn={setShown} />;
	return (
		<li>
			<Text>{t("noServer")}</Text>
		</li>
	);
}

function Voice({ voices, ...named }: RowProps) {
	const { t } = useMessages(messages);
	const [voice, setVoice] = usePreference(ReadingVoice);
	const [language, setLanguage] = usePreference(ReadingLanguage);
	const pick = async (next: string, ctx: Context) => {
		const chosen = next === SERVERS ? null : next;
		await setVoice(chosen, ctx);
		// A language the new voice doesn't speak would leave it silent.
		if (language !== null && !languagesOf(voices, chosen).some(({ id }) => id === language))
			await setLanguage(null, ctx);
	};
	const options = voices.engines.flatMap((engine) =>
		engine.voices.map(({ id, name }) => ({ value: id, label: `${engine.name}, ${name}` })),
	);
	return <Choice {...named} onPick={pick} options={leftTo(t("standard"), options)} value={voice ?? SERVERS} />;
}

function Language({ voices, ...named }: RowProps) {
	const { t } = useMessages(messages);
	const [voice] = usePreference(ReadingVoice);
	const [language, setLanguage] = usePreference(ReadingLanguage);
	const options = languagesOf(voices, voice).map(({ id, name }) => ({ value: id, label: name }));
	return (
		<Choice
			{...named}
			onPick={(next, ctx) => setLanguage(next === SERVERS ? null : next, ctx)}
			options={leftTo(t("standard"), options)}
			value={language ?? SERVERS}
		/>
	);
}

/** The speed, and under it, the last of the rows, a sample of all of them. */
function Speed({ voices: _, ...named }: RowProps) {
	const { t } = useMessages(messages);
	const [speed, setSpeed] = usePreference(ReadingSpeed);
	const sample = useSample();
	const options = SPEEDS.map((each) => ({ value: String(each), label: t("speedOf", each) }));
	return (
		<>
			<Choice
				{...named}
				onPick={(next, ctx) => setSpeed(Number(next), ctx)}
				options={options}
				value={String(speed)}
			/>
			<ActionRow disabled={sample.playing} Icon={PlayIcon} label={t("sample")} onChoose={sample.play} />
			<RowError text={sample.failed ? t("noSample") : undefined} />
		</>
	);
}

type Option = { readonly value: string; readonly label: string };

/** A setting's row: its values, kept at once. */
function Choice({
	onPick,
	...row
}: PreferenceControlProps & {
	readonly value: string;
	readonly options: readonly Option[];
	readonly onPick: (value: string, ctx: Context) => Promise<void>;
}) {
	const action = useAction();
	return (
		<>
			<PickRow
				{...row}
				onPick={(next) => void action.overlap((ctx) => onPick(next, ctx))}
				// A value that isn't offered (now) still shows.
				placeholder={row.value}
				presentation="dropdown"
			/>
			<RowError text={action.error} />
		</>
	);
}

/** A sample of the settings as they are, played in place of anything being read; `playing` until it has come. */
function useSample() {
	const hold = useHeld(DictationService, NO_PARAMS, NO_READ);
	const service = hold.kind === "ready" ? hold.held : undefined;
	const action = useAction(service);
	const [voice] = usePreference(ReadingVoice);
	const [language] = usePreference(ReadingLanguage);
	const [speed] = usePreference(ReadingSpeed);
	const [failed, setFailed] = useState(false);
	const play = async () => {
		pageVoice.unlock();
		if (service === undefined) return setFailed(true);
		setFailed(false);
		const answer = await action.run(async (ctx) => {
			const sample = await service.plain.sample({ voice, language, speed }, ctx);
			if (sample !== null) await pageVoice.sayFile(sample.wav);
			return sample !== null;
		});
		if (answer.kind !== "busy") setFailed(answer.kind === "failed" || !answer.value);
	};
	return { play: () => void play(), playing: action.pending, failed };
}

/** The languages of `voice`'s engine, or of the service's own voice's. */
function languagesOf(voices: Voices, voice: string | null): Voices["engines"][number]["languages"] {
	const id = voice ?? voices.voice;
	return voices.engines.find((engine) => engine.voices.some((each) => each.id === id))?.languages ?? [];
}

/** `options` after the one that leaves the choice to the speech service. */
function leftTo(label: string, options: readonly Option[]): readonly Option[] {
	return [{ value: SERVERS, label }, ...options];
}
