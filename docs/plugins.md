# The plugins in this repository

[Pi Roam](https://github.com/earendil-works/pi) is a server for working with agents in sessions, made by Earendil. This
repository holds plugins for it, one folder each, and nothing of Pi Roam itself. What is useful without Factory is a
plugin of its own: it works with Factory switched off and knows nothing of it. Factory needs Inbox and Loops.

| Plugin | Folder | What it does |
|:--|:--|:--|
| `souliane.factory` | `plugins/factory` | Factory: loops that build, review and merge on your GitHub repositories, tickets that go to several of them. Needs git, the GitHub CLI, `souliane.inbox` and `souliane.loops`. |
| `souliane.loops` | `plugins/loops` | Loops of your own in any place of Pi: an instruction and its times, a new session each time, the result as a document and in your Inbox. Ready-made ones come with it, such as a press review. |
| `souliane.status` | `plugins/status` | One line on every page: how much room Pi's machine has, what is left of your AI allowance, and what other plugins add, such as what is at work in Factory. |
| `souliane.dictate` | `plugins/dictate` | Two buttons beside Send: one writes what a person says into the message, the other reads the agent's new answers aloud. They show once a speech server answers. |
| `souliane.inbox` | `plugins/inbox` | The agents ask a person every question in the Inbox, on a card with choices and a free-text box that also closes when the answer comes in the chat or the question became needless. |
| `souliane.todo` | `plugins/todo` | A to-do list the agent keeps and people see beside the chat: what waits for them, what is at work, what comes next. |

## Layout

```text
package.json             lists the plugins ("chord": { "plugins": […] }), the same folders as npm workspaces, and
                         the development tools they share
package-lock.json        the exact versions of the development tools
scripts/
  link-release.sh        the same install from a Pi Roam release on the machine, to test against one that isn't on npm
  make-user.sh           a user of its own for the agents, on a Linux server
  quality/, site/        what `npm run check` and its like do, and the documentation as a site
plugins/
  <plugin>/              one plugin: plugin.json, plugin.ts, its facets, README.md, CHANGELOG.md, test/
    package.json         its version, its Pi Roam peer range, what its tests need, and its scripts
  shared/                no plugin: what more than one of them uses, built into each
```

The list sits in the `package.json` at the repository root because that is the one Pi Roam reads in a git source. A new
folder under `plugins/` with a `plugin.json` is a new plugin; only the table above and the site's menu
(`scripts/site/zensical.toml`) name it besides.

There is no `.npmrc` in here, and none may come: Pi Roam refuses a plugin source that configures npm.

Pi Roam's own Biome rules format these files (`biome.jsonc` extends them), so they are indented with tabs.

## Installing

From a tag of this repository, or from a checkout's folder:

```sh
pi-roam plugin install git:github.com/souliane/pi-roam-factory@<tag>
pi-roam plugin install <checkout>/plugins/inbox
```

A tag brings every plugin under `plugins/` and is pinned; `pi-roam plugin off <name>` turns one off. Without a tag the
source follows the default branch. A folder is watched: an edit waits for `pi-roam apply`. Installing needs a version of
Pi Roam that the plugins' peer range admits.

## Developing

Pi Roam is on npm since 1.11.0 and is a development dependency of each plugin: for its types and its test servers. The
running Pi's own copy is the one a plugin gets.

[`CONTRIBUTING.md`](../CONTRIBUTING.md) has the set-up, the commands and the limits.

| Tests | What they run on |
|:--|:--|
| `test/*.test.ts` | plain functions, or a real Pi Roam server with real session workers and a scripted model (`testServer`) |
| `test/*.test.tsx` | the page's components on page stand-ins, without a browser |

`.github/workflows/test.yml` runs them on GitHub for every pull request, and looks for secrets in every commit. A few
tests need a browser, a speech server or Pi Roam's own daemon on the machine. They say so, and run only where that is:
not on GitHub, so run them yourself when you change what they are about.

## Releasing

1. Raise the version in every `plugin.json` and `package.json`: all plugins carry the same number. README and
   `docs/install.md` name none. Each `CHANGELOG.md` gets its heading, which the Plugins page shows as what is new.
2. Stored data and the shapes of kinds and requests only ever change by a new version with a migration. A Pi can't go
   back to a plugin version older than such a change.
3. Tag the commit.
