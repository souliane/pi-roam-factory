# The plugins in this repository

[Pi Roam](https://github.com/earendil-works/pi) is a server for working with agents in sessions, made by Earendil. This
repository holds plugins for it, one folder each, and nothing of Pi Roam itself. What is useful without Factory is a
plugin of its own: it works with Factory switched off and knows nothing of it. Factory needs Inbox and Loops.

| Plugin | Folder | What it does |
|:--|:--|:--|
| `souliane.factory` | `plugins/factory` | Factory: loops that build, review and merge on your GitHub repositories, tickets that go to several of them. Needs git, the GitHub CLI, `souliane.inbox` and `souliane.loops`. |
| `souliane.loops` | `plugins/loops` | Loops of your own in any place of Pi: an instruction and its times, a new session each time, the result as a document and in your Inbox. Ready-made ones come with it, such as a press review. |
| `souliane.phone` | `plugins/phone` | Once you have left Pi, your phone says how many things wait for you in the Inbox and how much news is there, with a link and not a word of either. Needs an ntfy server; sends nothing until an admin wrote its address and you a topic. |
| `souliane.status` | `plugins/status` | One line on every page: how much room Pi's machine has, what is left of your AI allowance, and what other plugins add, such as what is at work in Factory. |
| `souliane.inbox` | `plugins/inbox` | The agents ask a person every question in the Inbox, on a card with choices and a free-text box that also closes when the answer comes in the chat or the question became needless. |
| `souliane.todo` | `plugins/todo` | A to-do list the agent keeps and people see beside the chat: what waits for them, what is at work, what comes next. |

## Layout

The `package.json` at the top lists the plugins, since that is the one Pi Roam reads in a git source. `plugins/shared/`
is no plugin: it holds what more than one of them uses, and is built into each. A new folder under `plugins/` with a
`plugin.json` is a new plugin; besides that list only the table above and the site's menu (`scripts/site/zensical.toml`)
name it.

There is no `.npmrc` in here, and none may come: Pi Roam refuses a plugin source that configures npm.

## Installing

[Install](install.md) says how, for all of them at once; `pi-roam plugin off <name>` turns one off. Inbox and the to-do
list can also come alone, from a checkout's folder; the others share code with their neighbours:

```sh
pi-roam plugin install <checkout>/plugins/inbox
```

A folder is watched: an edit waits for `pi-roam apply`.

## Developing

Pi Roam is on npm since 1.11.0 and is a development dependency of each plugin: for its types and its test servers. The
running Pi's own copy is the one a plugin gets.

[`CONTRIBUTING.md`](../CONTRIBUTING.md) has the set-up, the commands and the limits.

## What people get, and when

`main` is what people install, so it is always fit for that: each change comes by a pull request that was reviewed and
has green checks. It is squashed into one commit with the pull request's text as its message, so what is new stands
there, [under "Changelog"](../CONTRIBUTING.md#before-you-open-a-pull-request).

Stored data and the shapes of kinds and requests only ever change by a new number with a migration, and that counts for
each merge into `main`: people have it installed from then on. A Pi can't go back to a commit from before such a change.

A version is rare: only for something big, or a state that has proved stable. Then:

1. Collect what is new: `git log --format=%B <the last version's tag>..main` prints every message since it, with their
   sections "Changelog". Each line there goes into its plugin's `CHANGELOG.md` under `[Unreleased]` and its kind, beside
   what stands there already; lines that speak of the same become one. Where a heading is missing, make it.
2. Raise the number in the `package.json` at the top, in every plugin's `plugin.json` and `package.json`, and in the
   lock file: `npm run check` holds them together. README and `docs/install.md` name none as the newest. In each
   `CHANGELOG.md` `[Unreleased]` becomes its heading. It names whoever's change was taken over and who wants to be named.
3. Tag the commit on `main`, and make a release of it.
