// The factory's colours can be read in light and dark: 4.5 to 1 for text, 3 to 1 for a dot (WCAG AA), whatever is
// changed in `look.module.css`.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

const css = readFileSync(new URL("../look.module.css", import.meta.url), "utf8");

/** Each named colour, light and dark. */
const colours = new Map(
	[...css.matchAll(/--factory-([a-z-]+): light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)/g)].map(
		([, name, light, dark]) => [name!, { light: light!, dark: dark! }] as const,
	),
);

const GROUNDS = ["canvas", "surface", "soft"];
const TEXTS = ["ink", "quiet", "accent", "accent-near", "leaf"];
const DOTS = ["waiting", "working", "reviewing", "stuck", "done"];

/** How bright a colour is, as WCAG counts it. */
function brightness(hex: string): number {
	const [red, green, blue] = [1, 3, 5].map((at) => {
		const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
}

function contrast(one: string, other: string): number {
	const [light, dark] = [brightness(one), brightness(other)].sort((a, b) => b - a);
	return (light! + 0.05) / (dark! + 0.05);
}

it("has enough contrast in light and dark", () => {
	const pairs = [
		...TEXTS.flatMap((text) => GROUNDS.map((ground) => ({ text, ground, least: 4.5 }))),
		...DOTS.flatMap((text) => ["canvas", "surface"].map((ground) => ({ text, ground, least: 3 }))),
		{ text: "on-accent", ground: "accent", least: 4.5 },
		{ text: "on-accent", ground: "accent-near", least: 4.5 },
	];
	const weak = pairs.flatMap(({ text, ground, least }) =>
		(["light", "dark"] as const).flatMap((look) => {
			const is = contrast(colours.get(text)![look], colours.get(ground)![look]);
			return is >= least ? [] : [`${text} on ${ground}, ${look}: ${is.toFixed(2)}`];
		}),
	);
	assert.deepEqual(weak, []);
});
