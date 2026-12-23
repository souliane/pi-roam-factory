// Whether a review's pictures go onto its pull request too, repository by repository, behind one line.

import { RowList, useMessages, ValueRow } from "@earendil-works/pi-roam/v1/web";
import { OnSwitch } from "../shared/on-switch.tsx";
import type { MayConfigure } from "./access.ts";
import type { Repository } from "./contract.ts";
import { Fold } from "./fold.tsx";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";

export function PictureSwitches({
	repositories,
	may,
}: {
	readonly repositories: readonly Repository[];
	readonly may: MayConfigure | undefined;
}) {
	const { t } = useMessages(messages);
	const on = repositories.filter(({ picturesOnGitHub }) => picturesOnGitHub).length;
	return (
		<section className={styles.setting} data-factory-pictures-on-github="">
			<Fold note={t("onGitHubCount", on, repositories.length)} title={t("picturesOnGitHub")}>
				<RowList>
					{repositories.map(({ repository, public: shown, picturesOnGitHub }) => {
						const line = t(shown === false ? "picturesPrivateLine" : "picturesPublicLine");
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
