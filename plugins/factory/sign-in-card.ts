// The card that says that nobody is signed in to GitHub. Its first paragraph is all the Inbox shows of it while it is
// folded, so what the person wants to know stands there: that they needn't do anything with it.

/** The one choice: nobody is asked again until GitHub has answered in between. */
const KNOWN = "I know";

/** What stands still, and where; `""`: its name can't be had. */
export type Names = { readonly place: string; readonly machine: string };

export function signInText({ place, machine }: Names): string {
	const factory = place === "" ? "A factory" : `The factory in “${place}”`;
	const there = machine === "" ? "its machine" : `the machine “${machine}”`;
	return [
		"You needn't do anything with this card: it goes by itself once it works again.",
		`${factory} stands still, since nobody is signed in to GitHub on ${there}. No work is lost, it goes on where it was.`,
		"Somebody has to sign in at that machine, as the user the agents work as, in a terminal: `gh auth login`",
	].join("\n\n");
}

export const SIGN_IN_CARD = {
	title: "Nobody is signed in to GitHub",
	text: signInText({ place: "", machine: "" }),
	choices: [KNOWN],
};
