// Reading aloud in the person's own settings: whether its button shows, and the voice, its language and its speed, each
// with a sample to play. While no speech server answers, one line says how to get one, and nothing else shows.

import { Dropdown, IconButton, Text } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	SwitchRow,
	useAction,
	useHeld,
	useMessages,
	usePopup,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { type PreferenceControlProps, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { type ReactNode, useState } from "react";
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
export function ShowReadingRow(named: PreferenceControlProps) {
	const { t } = useMessages(messages);
	const voices = useVoices();
	if (voices === undefined) return null;
	if (voices !== null) return <ShowReadingSwitch {...named} />;
	return (
		<li>
			<Text>{t("noServer")}</Text>
		</li>
	);
}

function ShowReadingSwitch({ label, description }: PreferenceControlProps) {
	const [shown, setShown] = usePreference(ShowReading);
	const action = useAction();
	return (
		<>
			<SwitchRow
				checked={shown}
				description={description}
				label={label}
				onChange={(next) => void action.overlap((ctx) => setShown(next, ctx))}
			/>
			<Failure text={action.error} />
		</>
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
	return <Choice {...named} onPick={pick} options={leftTo(t("standard"), options)} value={voice} />;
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
			value={language}
		/>
	);
}

function Speed({ voices: _, ...named }: RowProps) {
	const { t } = useMessages(messages);
	const [speed, setSpeed] = usePreference(ReadingSpeed);
	const options = SPEEDS.map((each) => ({ value: String(each), label: t("speedOf", each) }));
	return (
		<Choice {...named} onPick={(next, ctx) => setSpeed(Number(next), ctx)} options={options} value={String(speed)} />
	);
}

type Option = { readonly value: string; readonly label: string };

/** A setting's row: its values, and a sample of how it all sounds now. */
function Choice({
	label,
	description,
	value,
	options,
	onPick,
}: PreferenceControlProps & {
	readonly value: string | null;
	readonly options: readonly Option[];
	readonly onPick: (value: string, ctx: Context) => Promise<void>;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	const action = useAction();
	const chosen = value ?? SERVERS;
	// A value that isn't offered (now) still shows.
	const items = options.some((option) => option.value === chosen)
		? options
		: [...options, { value: chosen, label: chosen }];
	const picker = (
		<Dropdown.Root<string>
			items={items}
			onOpenChange={popup.onOpenChange}
			onValueChange={(next) => {
				if (next !== null && next !== chosen) void action.overlap((ctx) => onPick(next, ctx));
			}}
			open={popup.open}
			value={chosen}
		>
			<Dropdown.Trigger aria-label={label} variant="ghost">
				<Dropdown.Value />
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner align="end">
					<Dropdown.Popup>
						<Dropdown.List>
							{items.map((item) => (
								<Dropdown.Item key={item.value} value={item.value}>
									<Dropdown.ItemText>{item.label}</Dropdown.ItemText>
									<Dropdown.ItemIndicator />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
	const sample = useSample();
	return (
		<>
			<ValueRow
				control={
					<>
						{picker}
						<IconButton
							aria-label={t("sample", label)}
							disabled={sample.playing}
							hierarchy="tertiary"
							onClick={sample.play}
							title={t("sample", label)}
						>
							<PlayIcon />
						</IconButton>
					</>
				}
				description={description}
				label={label}
			/>
			<Failure text={action.error ?? (sample.failed ? t("noSample") : undefined)} />
		</>
	);
}

function Failure({ text }: { readonly text: string | undefined }) {
	return text === undefined ? null : (
		<li>
			<ErrorLine text={text} />
		</li>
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
