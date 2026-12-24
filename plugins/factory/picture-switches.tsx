// Whether a review's pictures go onto its pull request too, private repository by private repository, behind one line.

import { RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { OnSwitch } from "../shared/on-switch.tsx";
import type { MayConfigure } from "./access.ts";
import type { Repository } from "./contract.ts";
import { Fold } from "./fold.tsx";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

export function PictureSwitches({
	repositories: all,
	may,
}: {
	readonly repositories: readonly Repository[];
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	// Of a review in a public repository GitHub gets one sentence and nothing else.
	const repositories = all.filter((each) => each.public === false);
	if (repositories.length === 0) return null;
	const on = repositories.filter(({ picturesOnGitHub }) => picturesOnGitHub).length;
	return (
		<section className={styles.setting} data-factory-pictures-on-github="">
			<Fold note={t("onGitHubCount", on, repositories.length)} title={t("picturesOnGitHub")}>
				<RowList>
					{repositories.map(({ repository, picturesOnGitHub }) => {
						const line = t("picturesPrivateLine");
						if (may === undefined)
							return (
								<ValueRow
									description={line}
									key={repository}
									label={repository}
									value={t(picturesOnGitHub ? "on" : "off")}
								/>
							);
						return (
							<OnSwitch
								key={repository}
								line={line}
								may={may}
								name={repository}
								on={picturesOnGitHub}
								turn={(next, ctx) => may.changeRepository({ repository, picturesOnGitHub: next }, ctx)}
							/>
						);
					})}
				</RowList>
			</Fold>
		</section>
	);
}
