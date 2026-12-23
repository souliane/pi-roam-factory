// The pictures of a change as addresses the page can show. A page signs in by a token that an image's address can't
// carry, so each picture's bytes come over the factory's own object, with its rights, and stay in the page.

import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { FactoryKind } from "./contract.ts";
import type { FactoryAt } from "./factory-at.ts";
import type { PictureId } from "./pictures.ts";

const NOTHING = [] as const;

export type PictureUrls = {
	/** The address of each picture that is there. */
	readonly urls: ReadonlyMap<PictureId, string>;
	/** Why one couldn't be had. */
	readonly error: string | undefined;
};

/** Loads `pictures` of the factory `at`, and lets them go with the component. */
export function usePictureUrls(at: FactoryAt, pictures: readonly PictureId[]): PictureUrls {
	const hold = useHeld(FactoryKind.contract, at, NOTHING);
	const may = hold.kind === "ready" ? hold.held.can.read : undefined;
	const { overlap, error } = useAction(may);
	const [urls, setUrls] = useState<PictureUrls["urls"]>(new Map());
	useEffect(() => {
		if (may === undefined) return;
		const made: string[] = [];
		let isLeft = false;
		const load = async (picture: PictureId) => {
			const loaded = await overlap((ctx) => may.picture({ picture }, ctx));
			if (isLeft || loaded.kind === "failed") return;
			const { mime, content } = loaded.value;
			const url = URL.createObjectURL(new Blob([Uint8Array.from(content)], { type: mime }));
			made.push(url);
			setUrls((known) => new Map(known).set(picture, url));
		};
		for (const picture of pictures) void load(picture);
		return () => {
			isLeft = true;
			for (const url of made) URL.revokeObjectURL(url);
		};
	}, [may, overlap, pictures]);
	return { urls, error: error ?? (hold.kind === "failed" ? hold.error : undefined) };
}
