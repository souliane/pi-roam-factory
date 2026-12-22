// Why the row above it couldn't be changed, as a row of the same list; nothing while there is nothing to say.

import { ErrorLine } from "@earendil-works/pi-roam/v1/web";

export function RowError({ text }: { readonly text: string | undefined }) {
	return text === undefined ? null : (
		<li>
			<ErrorLine text={text} />
		</li>
	);
}
