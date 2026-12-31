# Contributing

Thank you for looking. For a small fix, open a pull request. For anything bigger, open an issue first, so that nobody
builds something that doesn't fit.

One person reads what comes in, so an answer can take some days. What stands on `main` is what people install, so each
merge has to work for them. A change of yours that was taken over is there from then on, and the changelog names you if
you like.

Factory reviews pull requests here, too, and writes one sentence under yours: nothing to change, or something to change.
What it found doesn't stand there. That is no silent no: the person who reads your pull request tells you, with their
answer.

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
npm run hooks:install     # once for a clone: the checks run before each commit, and nothing red gets into its `main`
```

| At the top | What it does |
|:--|:--|
| `npm run format` | puts right what can be put right by itself |
| `npm run check` | types, lint, who imports whom, nothing copied, nothing unused, every link and picture; seconds |
| `npm run quality` | the same, and files, spelling, workflows and secrets: what runs before a commit, over everything |
| `npm run gate` | says whether the branch you are on may be merged into `main` |
| `npm run coverage` | all tests but those of `test:update`, and whether they reach enough; many minutes |
| `npm run coverage:some -- <base> <test files>` | these test files, and each line changed since `<base>` that none of them runs |
| `npm run quick` | the engine's tests and those that name a file changed since `origin/main`; says which it left out |
| `npm run browser` | the tests that need a real browser, with `CHROMIUM_BIN`; everywhere else they are skipped. Before each publishing |
| `npm run test:update` | the long tests of `scripts/update/`, which start a Pi, stop it and cut it off; minutes |
| `npm run mutation` | breaks the riskiest code on purpose and counts what no test notices, then runs `test:update`; every Monday by itself |
| `npm run packages` | known holes, signatures, and nothing newer than a week |
| `npm run lock` | makes `package-lock.json` anew after a change in a `package.json`, without what is newer than a week |
| `npm run site` | builds these texts as a site into `.site/public`; needs [uv](https://docs.astral.sh/uv/) |

The site is made of the README, `docs/` and the plugins' READMEs, so nothing is written twice. A new page needs its line
in `scripts/site/zensical.toml`.

In the folder of a plugin, `npm test` and `npm run test:page` run its tests. No test talks to GitHub or to a model: both
are played by stand-ins. More about the plugins is in [`docs/plugins.md`](docs/plugins.md).

A push that changes anything in `.github/` is refused: a workflow runs with the repository's rights as soon as it is there.
A maintainer reads the change first, and then pushes it with `WORKFLOWS_READ=yes git push …`.

The hooks are quick help, no lock: `git commit --no-verify` goes past them. What holds is the gate of `main` and GitHub's
own run.

A page test loads [`plugins/shared/test/red-page.ts`](plugins/shared/test/red-page.ts), by its kit or itself: then a wrong one
ends after 20 seconds at most and says why. Compare an element with `assert.ok(element === null)`, never with
`assert.equal`.

## The limits

GitHub runs the same commands for every pull request.

- **Size:** 500 lines a file, 50 a function, complexity 10, 5 parameters. Split by meaning, never by length.
- **Lint:** every stable rule of Biome. The ones left out stand in `biome.jsonc` with the reason.
- **Boundaries:** `.dependency-cruiser.mjs`. The engine knows nothing of the plugin, what decides reaches nothing
  outside, a page reaches nothing of the server, nothing goes in circles. And `.dependency-cruiser.borders.mjs`: no
  other plugin knows Factory, and one uses another by its `contract*.ts` alone.
- **Tests:** 93 % of lines, branches and functions, and every changed line. None without an assertion. A few
  skip themselves where a browser or Pi Roam's daemon is missing, as on GitHub; no other may. Each run
  ends with the files and reasons of what it skipped.
- **Errors:** none is thrown away without a word.
- **As Pi's developers write it:** a union has a `kind` and is never told apart with `in`; values are compared field by
  field, never as JSON; imports stand at the top; no `any`; exact versions.
- **Few settings:** first ask whether the code can decide it, or whether one good value is enough. Every row people see and
  every key of `factory.json` is counted in `scripts/quality/settings.txt`, read from the drawn pages and the schema. A
  longer list needs a line in the commit for each new one: `Setting: <its name there>: <why, and which one went>`.
- **Packages:** a new name in `package-lock.json` needs its reason too, in a line `Weakens: package-lock.json: <why>`.
  So does a line in a `requirements` file, or a change of a settings file for packages, such as `.npmrc`.
- **Known holes:** a hole goes on [the list](scripts/quality/accepted-holes.ts), for fourteen days at most, only where
  no mended version is a week old and it does no harm here; a person says yes to each new entry first. A hole that isn't
  there, or whose day is over, turns `npm run packages` red: on a push to `main`, in the weekly run, on your machine, and
  in a pull request that changes `package-lock.json` or the list. Any other pull request only names it.
- **Nothing unwired:** no text that nobody says, and no script that nobody starts. What is for later comes later.
- **Lines:** a commit that grows the product by more than 300 lines, tests aside, says in a line
  `Grows: <what people get for it>`. The whole has a ceiling, the number in `scripts/quality/most-lines.txt`, and it
  goes up only when a person has said so. A change that would grow the product past it first takes something out. Only
  if nothing can go, hand it in with what you looked at and what each would cost, so that one answer is enough. With
  their yes, write the new number there and say `Grows:`, too.
- **Commits:** [Conventional Commits](https://www.conventionalcommits.org), such as `fix(engine): say why it waits`.

The gate asks at every move of `main`, by a merge, a commit or a reset: it has to be green, and what is weaker needs its
reason there too.

There is one way to make an exception: say why, in place. `// biome-ignore lint/<group>/<rule>: <why>` beside the line,
or, for a limit, a setting or a deleted test, a line in the commit message or in the pull request's text: `Weakens:
<file>: <why>`.

## The version

The version stands in the `package.json` at the top, and `npm run check` holds the plugins to it. No pull request raises
it: people install from `main`, and a new number is [rare](docs/plugins.md#what-people-get-and-when).

## Before you open a pull request

- A change in behaviour comes with a test that fails without it.
- Whoever changes something in `scripts/update/` runs `npm run test:update` once before handing in, and names the
  result in the pull request.
- `npm run coverage:some -- origin/main <your test files>` names the changed lines that none of them runs, in the time
  these files take: that is for the end, not for each step. The complete run turns red for a changed line that no test
  runs.
- What is sent to GitHub and read from it is compared whole, with a snapshot. Look at a changed snapshot before you
  accept it.
- A stored shape changes only with a new version and a step from the old one.
- Texts people read are plain and short, and say what to do next when something went wrong.
- Examples use the made-up shop `acme/shop`. No real names, servers or tokens.
- After a change in `instructions/`, run `npm run instructions`: it puts the texts into the plugin's code. After one in
  `plugins/factory/engine/in-page.ts`, or of axe-core's version, run `npm run page-script`.
- Whoever changes a ready-made loop's text in `plugins/loops/templates/` sets the mark in its first line: the next
  number, and whether the agent does more by itself than before, yes also where it only may. The text as `main` has it
  goes into `templates/former/` (a test says how), then run `npm run templates`. The section below says what such loops
  then do otherwise: those whose text nobody changed take it by themselves.
- What a user would notice is said in the pull request's text, in a section `## Changelog`, the last of what you write
  there. Each line is one thing: the plugin, the kind (Added, Changed, Removed, Fixed or Security) and what somebody
  notices, that is what it is for them, what is otherwise than before, and what to do:

  ```
  ## Changelog

  factory, Fixed: A check whose machine was lost runs once more by itself. It asked you how to start it again.
  ```

  Where nobody notices anything, there is no section. A repair that changes what somebody notices changes the section,
  too.
- A change doesn't touch any `CHANGELOG.md`: whoever makes [a version](docs/plugins.md#what-people-get-and-when) writes
  there. Only a line under `[Unreleased]` that isn't true any more may be corrected, in a change of its own. A change
  begun before this rule has its line there in place of the section, and no review asks for that to change. The sections
  with a number are published and stay as they are.

Reporting a weakness: [`SECURITY.md`](SECURITY.md).
