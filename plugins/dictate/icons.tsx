// Drawn here (Pi Roam's icon set has neither): a microphone beside lines of text, so it doesn't read as a voice
// conversation's microphone; a loudspeaker, with sound waves once reading is on; a stop square; a play triangle.

import type { ReactNode } from "react";

function Line({ children }: { readonly children: ReactNode }) {
	return (
		<svg
			aria-hidden="true"
			fill="none"
			height="1.25em"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth="2"
			viewBox="0 0 24 24"
			width="1.25em"
		>
			{children}
		</svg>
	);
}

function Solid({ children }: { readonly children: ReactNode }) {
	return (
		<svg aria-hidden="true" fill="currentColor" height="1.25em" viewBox="0 0 24 24" width="1.25em">
			{children}
		</svg>
	);
}

export function DictateIcon() {
	return (
		<Line>
			<rect height="9" rx="2.5" width="5" x="4" y="3" />
			<path d="M2 10a4.5 5 0 0 0 9 0M6.5 15v5M15 7h7M15 12h7M15 17h4" />
		</Line>
	);
}

export function SpeakerIcon({ on }: { readonly on: boolean }) {
	return (
		<Line>
			<path d="M4 9.5v5h3.5l5 4v-13l-5 4z" />
			<path d={on ? "M16 9a4.5 4.5 0 0 1 0 6M18.5 6a9 9 0 0 1 0 12" : "M17 9.5l5 5M22 9.5l-5 5"} />
		</Line>
	);
}

export function StopIcon() {
	return (
		<Solid>
			<rect height="12" rx="2" width="12" x="6" y="6" />
		</Solid>
	);
}

export function PlayIcon() {
	return (
		<Solid>
			<path d="M8 5.5v13l11-6.5z" />
		</Solid>
	);
}
