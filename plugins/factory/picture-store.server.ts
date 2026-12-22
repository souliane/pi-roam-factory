// The kept pictures as the plugin's server code calls them (`PictureStore`). It checks no caller: the factory does.

import { arr, bytes, int, method, nul, obj, str, union } from "@earendil-works/pi-roam/v1";
import { FactoryId, RepositoryName } from "./contract.ts";
import { PictureId, SeenPages } from "./pictures.ts";
import { factoryPlugin } from "./plugin.ts";

/** A piece of work, whose pictures come and go together. */
const WORK = { factory: FactoryId, repository: RepositoryName, key: str() };

export const PictureStore = factoryPlugin.local("picture-store", {
	version: 1,
	params: {},
	members: {
		/** Keeps what a change shows, in place of what was kept for this piece of work. */
		keep: method(
			obj({
				...WORK,
				seen: arr(obj({ page: str(), what: str(), width: int(), before: union([bytes(), nul()]), after: bytes() })),
			}),
			SeenPages,
		),
		/** A picture of `factory`; `null`: it has none by this id. */
		picture: method(
			obj({ factory: FactoryId, picture: PictureId }),
			union([obj({ mime: str(), content: bytes() }), nul()]),
		),
		/** Deletes the pictures of a piece of work. Safe to repeat. */
		forget: method(obj(WORK)),
		/** Deletes every picture of a factory. Safe to repeat. */
		forgetAll: method(obj({ factory: FactoryId })),
	},
});
