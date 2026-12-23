/** An id that is none: the tables keep an empty text where nobody, no place and no session is meant. */
export function none<Id extends string>(): Id {
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: an empty text is no id of anything, and every reader asks for it.
	return "" as Id;
}
