// The sheet that adds repositories, from those the person may write to on GitHub, searched by name; a whole name typed is
// offered too, found or not.

import { Button, Stack, Text } from "@earendil-works/elanor-react";
import {
	ActionRow,
	CheckRow,
	ErrorLine,
	RowList,
	SearchField,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { type Dispatch, type SetStateAction, useState } from "react";
import { withoutIds } from "../shared/without-ids.ts";
import type { MayConfigure } from "./access.ts";
import { type Offer, offerOf } from "./catalog-offer.ts";
import type { Catalog, Repository } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./pages.module.css";
import { Told } from "./setup-notices.tsx";

/** How many of the repositories found show at once; a search finds the others. */
const FOUND_SHOWN = 100;

type Props = {
	readonly catalog: Catalog;
	readonly listed: readonly Repository[];
	readonly may: MayConfigure;
	/** Reads the catalog from GitHub. */
	readonly find: () => void;
	/** Why it couldn't be asked for. */
	readonly error: string | undefined;
	readonly onAdded: () => void;
};

export function AddRepositories({ catalog, listed, may, find, error, onAdded }: Props) {
	const { t } = useMessages(messages);
	const [query, setQuery] = useState("");
	const [others, setOthers] = useState(false);
	const [chosen, setChosen] = useState<readonly string[]>([]);
	const offer = offerOf(catalog.repositories, listed, { query, others, chosen });
	return (
		<Stack align="stretch" data-factory-add="" gap="small">
			<Text className={styles.quiet}>{t("catalogLine")}</Text>
			<SearchField onChange={setQuery} placeholder={t("searchRepositories")} value={query} />
			<Reading catalog={catalog} error={error} />
			<RowList>
				<Offered chosen={chosen} offer={offer} setChosen={setChosen} />
				{offer.hasOthers ? <CheckRow checked={others} label={t("catalogOthers")} onChange={setOthers} /> : null}
				{catalog.reading ? null : <ActionRow label={t("catalogAgain")} onChoose={find} />}
			</RowList>
			<Nothing catalog={catalog} offer={offer} />
			<AddChosen chosen={chosen} may={may} onAdded={onAdded} setChosen={setChosen} />
		</Stack>
	);
}

/** That GitHub is being read, or why it couldn't be. */
function Reading({ catalog: { reading, failure }, error }: Pick<Props, "catalog" | "error">) {
	const { t } = useMessages(messages);
	if (reading) return <Text role="status">{t("catalogReading")}</Text>;
	const why = error ?? failure?.text;
	return why === undefined ? null : <Told semantic="negative">{withoutIds(why)}</Told>;
}

type Choosing = {
	readonly chosen: readonly string[];
	readonly setChosen: Dispatch<SetStateAction<readonly string[]>>;
};

function Offered({ offer: { publicOnes, extra, found }, chosen, setChosen }: Choosing & { readonly offer: Offer }) {
	const { t } = useMessages(messages);
	const choose = (name: string, on: boolean) =>
		setChosen((now) => (on ? [...now, name] : now.filter((each) => each !== name)));
	return (
		<>
			{publicOnes.length === 0 ? null : (
				<ActionRow
					label={t("catalogPublic", publicOnes.length)}
					onChoose={() => setChosen((now) => [...new Set([...now, ...publicOnes])])}
				/>
			)}
			{extra.map((name) => (
				<CheckRow checked={chosen.includes(name)} key={name} label={name} onChange={(on) => choose(name, on)} />
			))}
			{found.slice(0, FOUND_SHOWN).map(({ repository, archived, fork, public: shown }) => (
				<CheckRow
					checked={chosen.includes(repository)}
					description={[
						t(shown ? "isPublic" : "isPrivate"),
						...(archived ? [t("isArchived")] : []),
						...(fork ? [t("isFork")] : []),
					].join(" · ")}
					key={repository}
					label={repository}
					onChange={(on) => choose(repository, on)}
				/>
			))}
		</>
	);
}

/** That nothing fits, once GitHub was read. */
function Nothing({
	offer: { found, extra, none },
	catalog: { reading, readAt },
}: Pick<Props, "catalog"> & { readonly offer: Offer }) {
	const { t } = useMessages(messages);
	if (found.length + extra.length > 0 || reading || readAt === null) return null;
	return <Text className={styles.quiet}>{t(none ? "catalogNone" : "catalogNoMatch")}</Text>;
}

/** Adds those chosen one by one; after a refusal the rest stays chosen. */
function AddChosen({ chosen, setChosen, may, onAdded }: Choosing & Pick<Props, "may" | "onAdded">) {
	const { t } = useMessages(messages);
	const action = useAction(may);
	const add = async () => {
		const result = await action.run(async (ctx) => {
			for (const repository of chosen) {
				await may.addRepository({ repository }, ctx);
				setChosen((now) => now.filter((each) => each !== repository));
			}
		});
		if (result.kind === "done") onAdded();
	};
	return (
		<>
			<ErrorLine text={action.error} />
			<div className={styles.foot}>
				<Button disabled={chosen.length === 0} onClick={() => void add()} pending={action.pending}>
					{t("addChosen", chosen.length)}
				</Button>
			</div>
		</>
	);
}
