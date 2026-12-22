// A web shop's factory in full swing, invented: what the pictures in the README show.

import type { RequestId } from "@earendil-works/pi-roam/v1";
import {
	ago,
	CATALOG,
	DOCUMENT,
	item,
	loops,
	ownLoop,
	REQUEST,
	REVIEW,
	repository,
	run,
	SESSION,
	SETTINGS,
	TICKET,
	ticket,
} from "./sample.ts";

/** Each state member of the kind with its value. */
export function shop(request: RequestId = REQUEST) {
	const python = { ticket: TICKET, kind: "ticket", title: "Move to Python 3.14", key: "ticket:t1" } as const;
	const board = [
		item(48, "asked-to-merge", {
			title: "Remember the delivery address at checkout",
			review: REVIEW,
			building: SESSION,
			request,
			since: ago(6),
		}),
		item(21, "building", {
			...python,
			repository: "acme/search",
			number: null,
			url: null,
			building: SESSION,
			since: ago(14),
		}),
		item(17, "proposed", {
			...python,
			repository: "acme/emails",
			url: "https://github.com/acme/emails/pull/17",
			building: SESSION,
			since: ago(3),
		}),
		item(47, "merged", { ...python, building: SESSION, since: ago(40) }),
		item(49, "reviewing", {
			title: "Show the price with tax in the basket",
			review: REVIEW,
			building: SESSION,
			since: ago(2),
		}),
		item(51, "found", {
			key: "issue:51",
			kind: "issue",
			url: "https://github.com/acme/shop/issues/51",
			title: "The search forgets the filter after going back",
			since: ago(1),
		}),
		item(44, "merged", {
			title: "Sort orders by date",
			building: SESSION,
			review: REVIEW,
			cost: 1.84,
			since: ago(180),
		}),
		item(12, "merged", {
			repository: "acme/emails",
			url: "https://github.com/acme/emails/pull/12",
			title: "Send the receipt as text too",
			since: ago(300),
		}),
	];
	const names = ["acme/emails", "acme/search", "acme/shop"];
	const did: Readonly<Record<string, readonly string[]>> = {
		"code acme/shop": ["Found issue #51."],
		"code acme/search": ['Started "Move to Python 3.14".'],
		"review acme/shop": ["Started the review of #49."],
		"ship acme/shop": ["Merged #47."],
	};
	return {
		settings: SETTINGS,
		loops: loops(),
		preset: "working",
		pause: null,
		repositories: names.map((name) =>
			repository(name, {
				public: name !== "acme/emails",
				warnings:
					name === "acme/shop"
						? []
						: [
								{
									text: `main of ${name} isn't protected on GitHub.`,
									url: `https://github.com/${name}/settings/branches`,
								},
							],
			}),
		),
		runs: ["code", "review", "ship"].flatMap((loop) =>
			names.map((name) =>
				run(loop, {
					repository: name,
					did: [...(did[`${loop} ${name}`] ?? [])],
					// Reviewing looks every 5 minutes, the others every 10.
					nextRunAt: ago(loop === "review" ? -2 : -7),
				}),
			),
		),
		catalog: CATALOG,
		ownLoops: [
			ownLoop({
				results: [
					{ at: ago(200), title: "Tuesday: a new way to pay, and what it costs a small shop", document: DOCUMENT },
					{ at: ago(1640), title: "Monday: parcels get dearer in January", document: DOCUMENT },
				],
			}),
		],
		tickets: { rows: [ticket()], moreAfter: false },
		board: { rows: board.sort((a, b) => b.since - a.since), moreAfter: false },
	};
}
