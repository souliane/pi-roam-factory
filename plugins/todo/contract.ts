// The kind (`souliane.todo.list`): a list of what is to do, in a session or a place. Data only: every facet imports it.

import {
	arr,
	EpochMs,
	editor,
	type IdOf,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	participant,
	SessionId,
	type Static,
	str,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import type { EntryId } from "@earendil-works/pi-roam/v1/worker";
import { messages } from "./messages.ts";
import { todoPlugin } from "./plugin.ts";

// The plugin's message catalog, for translations (`translations`).
export { messages } from "./messages.ts";

/** The most items a list holds, done ones too. */
export const ITEMS_MAX = 500;

/** How many one call adds or changes. */
const AT_ONCE_MAX = 50;

/** `open`: nobody is on it; `working`; `waits`: for something; `asks`: for a person; `done`. */
export const State = oneOf("open", "working", "waits", "asks", "done");
export type State = Static<typeof State>;

const Line = str({ max: 500 });

/** Something to read about an item. */
const Address = obj({ title: str({ min: 1, max: 200 }), url: str({ min: 1, max: 2000 }) });

/** The message an item comes from. */
export const From = obj({ session: SessionId, conversation: str<ConversationKey>(), entry: int<EntryId>() });
export type From = Static<typeof From>;

const What = str({ min: 1, max: 500 });
const Links = arr(Address, { max: 10 });

/** One thing to do. A text that is `""` was not given. */
export const Item = obj({
	/** Its number on this list, never given twice. */
	item: int(),
	text: What,
	state: State,
	/** Who is on it: a subagent, a session or a person, by name. */
	who: Line,
	waitsFor: Line,
	/** What has to be true, where that isn't plain. */
	doneWhen: Line,
	/** What shows that it is done. */
	proof: Line,
	links: Links,
	from: union([From, nul()]),
	changedAt: EpochMs,
});
export type Item = Static<typeof Item>;

const DETAILS = {
	state: opt(State),
	who: opt(Line),
	waitsFor: opt(Line),
	doneWhen: opt(Line),
	proof: opt(Line),
	links: opt(Links),
};

/** A new item, `open` unless it says otherwise. */
export const NewItem = obj({ text: What, ...DETAILS });
export type NewItem = Static<typeof NewItem>;

/** A change of item `item`: each field given replaces its own. */
export const ItemChange = obj({ item: int(), text: opt(What), ...DETAILS });
export type ItemChange = Static<typeof ItemChange>;

export const NewItems = arr(NewItem, { min: 1, max: AT_ONCE_MAX });
export const ItemChanges = arr(ItemChange, { min: 1, max: AT_ONCE_MAX });

/** A list's one view. */
export const TodoView = todoPlugin.view("list");

export const TodoKind = todoPlugin.thing("list", {
	version: 1,
	make: { atLeast: editor },
	input: obj({}),
	/** In their order: what comes first is to be done first. */
	state: { items: arr(Item) },
	methods: {
		/** Adds items at the end; answers their numbers. */
		add: method(obj({ items: NewItems, from: opt(From) }), arr(int())),
		/** All of them, or none when one is refused. */
		change: method(obj({ changes: ItemChanges })),
		/** Puts an item before another one; `null`: at the end. */
		move: method(obj({ item: int(), before: union([int(), nul()]) })),
		remove: method(obj({ item: int() })),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["items"], atLeast: viewer },
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "add", "change", "move", "remove"],
			atLeast: participant,
		},
	},
});

/** A list's id. */
export type TodoId = IdOf<typeof TodoKind>;
export const TodoId = str<TodoId>();
