/** Each kind of card the engine asks with. A new one goes through `every-card.test.ts` first: what becomes of words on it? */
export const KNOWN_CARDS: readonly string[] = [
	"outsider: Yes, go ahead | No",
	"merge: Merge | Not now",
	"stuck: Try again | Leave it",
	"stuck: Leave it | Try again",
	"stuck: Send it | Leave it",
	"stuck: Let an agent repair it | Leave it",
	"stuck: I told its author | Leave it",
	"stuck: Close it | Leave it",
];
