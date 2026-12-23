// How long ago something was, for the end of a sentence: under a minute it is "just now".

import { inWords } from "../shared/when.ts";
import type { TextsIn } from "./messages.ts";

const MINUTE = 60_000;

export function agoIn(at: number, now: number, { t, locale }: TextsIn): string {
	return now - at < MINUTE ? t("justNow") : inWords(at, now, locale);
}
