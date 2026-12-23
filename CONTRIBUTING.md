# Contributing

Thank you for looking. For a small fix, open a pull request. For anything bigger, open an issue first, so that nobody
builds something that doesn't fit.

## Where a change belongs

All of it is TypeScript.

- **What the factory does on GitHub, and when:** `plugins/factory/engine/`. The steps a piece of work can take are one
  table, `engine/flow.ts`, with a sentence above it that says how to read a row. What decides is pure: it is given what
  was read from GitHub, and touches neither network, clock nor disk.
- **What people see and press, and how sessions are started:** the rest of `plugins/factory/`. It holds no rule about
  GitHub.
- **What an agent is told:** `plugins/factory/instructions/`. About 60 lines each at most; every line has to change
  what an agent does.

## Set it up

You need Node 26.15.1 or newer. The version stands in `.node-version`, and `npm run check` holds whatever else names it
to that file. Pi Roam itself comes from npm, for the types and the tests:

```sh
npm ci --ignore-scripts   # at the top; no package runs a script of its own on your machine
npm run quality:install   # once: the checks run before each commit
npm run gate:install      # once: nothing red gets into `main` of this clone
```

| At the top | What it does |
|:--|:--|
| `npm run format` | puts right what can be put right by itself |
| `npm run lint:shorten` | takes what you repaired out of the list of known faults |
| `npm run check` | types, lint, who imports whom, nothing copied, nothing unused, every link and picture; seconds |
| `npm run quality` | the same, and files, spelling, workflows and secrets: what runs before a commit, over everything |
| `npm run gate` | says whether the branch you are on may be merged into `main` |
| `npm run coverage` | all tests, and whether they reach enough; many minutes |
| `npm run browser` | the tests that need a real browser, with `CHROMIUM_BIN`; everywhere else they are skipped. Before each publishing |
| `npm run mutation` | breaks the riskiest code on purpose and counts what no test notices; every Monday by itself |
| `npm run packages` | known holes, signatures, and nothing newer than a week |
| `npm run lock` | makes `package-lock.json` anew after a change in a `package.json`, without what is newer than a week |
| `npm run site` | builds these texts as a site into `.site/public`; needs [uv](https://docs.astral.sh/uv/) |

The site is made of the README, `docs/` and the plugins' READMEs, so nothing is written twice. A new page needs its line
in `scripts/site/zensical.toml`.

In the folder of a plugin, `npm test` and `npm run test:page` run its tests. No test talks to GitHub or to a model: both
are played by stand-ins. More about the plugins is in [`docs/plugins.md`](docs/plugins.md).

## The limits

GitHub runs the same commands for every pull request.

- **Size:** 500 lines a file, 50 a function, complexity 10, 5 parameters. Split by meaning, never by length.
- **Lint:** every stable rule of Biome. The ones left out stand in `biome.jsonc` with the reason.
  Faults that are known and not repaired yet are counted in `scripts/quality/known.json`; the list may only get shorter.
- **Boundaries:** `.dependency-cruiser.mjs`. The engine knows nothing of the plugin, what decides reaches nothing
  outside, a page reaches nothing of the server, nothing goes in circles. And `.dependency-cruiser.borders.mjs`: no
  other plugin knows Factory, and one uses another by its `contract*.ts` alone.
- **Tests:** 93 % of lines, branches and functions, and every changed line. None without an assertion. A few
  skip themselves where a browser, a speech server or Pi Roam's daemon is missing, as on GitHub; no other may. Each run
  ends with the files and reasons of what it skipped.
- **Errors:** none is thrown away without a word.
- **As Pi's developers write it:** a union has a `kind` and is never told apart with `in`; values are compared field by
  field, never as JSON; imports stand at the top; no `any`; exact versions.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org), such as `fix(engine): say why it waits`.

The gate asks at every move of `main`, by a merge, a commit or a reset: it has to be green, and what is weaker needs its
reason there too.

There is one way to make an exception: say why, in place. `// biome-ignore lint/<group>/<rule>: <why>` beside the line,
or, for a limit, a setting or a deleted test, a line in the commit message: `Weakens: <file>: <why>`.

## Before you open a pull request

- A change in behaviour comes with a test that fails without it.
- What is sent to GitHub and read from it is compared whole, with a snapshot. Look at a changed snapshot before you
  accept it.
- A stored shape changes only with a new version and a step from the old one.
- Texts people read are plain and short, and say what to do next when something went wrong.
- Examples use the made-up shop `acme/shop`. No real names, servers or tokens.
- After a change in `instructions/`, run `npm run instructions`: it puts the texts into the plugin's code.
- Add a line to the plugin's `CHANGELOG.md` when a user would notice the change.

Reporting a weakness: [`SECURITY.md`](SECURITY.md).
