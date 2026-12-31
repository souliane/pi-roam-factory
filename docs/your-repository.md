# Getting a repository ready

The factory works with any repository that you can write to. These things make its work better.

## Tests on GitHub

A workflow that runs the tests for each pull request is what everything rests on: a merge waits for green checks, and a
red one is repaired. A review doesn't wait, except for a stranger's pull request and an update by Dependabot. A pull
request without any checks is never merged without asking you.

A check that is left out counts as nothing red, for GitHub and for the factory. So don't let a word in the title or the
text of a pull request switch one off that has to hold: the change could be merged without it.

[Protect the default
branch](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
and require its checks. The factory warns you of every one that isn't protected, except where GitHub offers no
protection: in private repositories of its free plan. It asks when it checks a repository: once a day, and every five
minutes while something is missing there.

## How work gets onto GitHub

The factory's work is reviewed on your machine first, and then the factory sends it, not the agent. That makes some
things different:

- **It comes as one commit.** Its message is the title of the pull request alone. Say in `AGENTS.md` how such a title
  has to look.
- **It isn't signed,** and no hook of yours runs when it is sent. A rule on GitHub that demands signed commits refuses
  it, and what your `pre-push` hook looks for belongs into a workflow.
- **A file kept with Git LFS can't be sent.** A card says so; push such a change by hand.
- **GitHub's checks begin only after the review.** When a check is red, the agent gets what it printed, if it is a job
  of GitHub Actions.

**In a private repository** one of the factory's pull requests is on its way at a time, beside one in repair, and up to
five finished pieces of work go out together, a commit each. Allow merge commits or rebasing there: where only squashing is allowed,
they become one commit. Once it is open, agents push its repairs themselves.

Pieces that each add a line at the same place of a list, such as a changelog, don't fit onto each other, and each costs
a repair and a review. Spare those with a line in `.gitattributes` on your default branch:

```
CHANGELOG.md merge=union
```

It is for lists alone, never for code: of a line that both changed, both stay. It takes git 2.41 or newer on the agents'
machine; with an older one a clash with the default branch also shows only after the review.

**In a public one** each piece of work has its own pull request, and each repair is [reviewed here
first](safety.md#what-gets-into-a-public-repository), too. `.factory/setup` isn't signed in to GitHub there, so what it
fetches has to be public.

## Words for the agents

An agent reads in the repository how to install, start and test it. Write that down in `AGENTS.md` or the README, with
the commands. What a change must never do belongs there too: the review holds a change against these rules as they are
on the default branch.

Say there how to run a single test file, and one browser test. The agents run only a few test files, those nearest to
their change; the whole suite runs on GitHub, once for each push. Only where no workflow runs the tests, the agents run
them all.

**What blocks:** a review sends a pull request back only for a real mistake: something asked for that is missing, a
wrong result, money, security, lost data, a broken page, less checked than before, or what nobody can take back. The
rest it says once, and that holds nothing up. If more has to block here, name it under that heading in `AGENTS.md`, for
example:

```
What blocks: a changed address of the API without a line in docs/api.md
```

**Look at:** before an agent builds the first of its kind in your repository, such as signing, a login or sending mail,
or changes how a whole part works, it looks how others solved that, and the pull request says what it took and what it
didn't. Name the projects whose way you like, each with what for:

```
Look at: https://github.com/saleor/saleor for baskets, prices and taxes
```

**One command of theirs ends after 45 minutes at most,** and after 15 where the agent asks for no longer. If your tests
or a build take longer in one command, say there how to run them in parts. A command that plainly waits for GitHub's
checks is refused, since the factory waits for them itself.

## `.factory/setup` and `.factory/teardown`

Each piece of work gets a folder of its own, a git worktree. When your tests need more than the files in it, such as
packages, a database or a running server, put two programs into the repository, in any language. The first runs in the
folder before every session that builds, reviews or repairs there, the second before the folder goes.

```sh
#!/bin/sh
# .factory/setup
set -e
npm ci
dropdb --if-exists "$FACTORY_DATABASE"
createdb "$FACTORY_DATABASE"
echo "DATABASE_URL=postgres:///$FACTORY_DATABASE" >> "$FACTORY_ENV"
```

```sh
#!/bin/sh
# .factory/teardown
dropdb --if-exists "$FACTORY_DATABASE"
```

Both must be executable (`git update-index --chmod=+x .factory/setup`). These names are in their environment, and in the
session's shell too:

| Name | What it is |
|:--|:--|
| `FACTORY_NAME` | a name for this folder, for containers and the like |
| `FACTORY_PORT` | the first of 20 ports for this folder's servers |
| `FACTORY_DATABASE` | a name for this folder's database |
| `COMPOSE_PROJECT_NAME` | the same as `FACTORY_NAME`, for Docker Compose |
| `FACTORY_ENV` | only for the two programs: a file. Each line `NAME=value` written to it goes into the session's shell |

- **Setup must be able to run twice in the same folder.** If it fails the second time, the factory runs teardown and
  starts it once more from the beginning.
- **They get a clean environment:** besides the names above only what a shell needs, such as `HOME`, `PATH` and `LANG`,
  and `DOCKER_HOST` where the machine sets it. No key of Pi Roam's server is in it.
- **Time:** setup may take twenty minutes, teardown two.
- **When setup fails,** nothing starts in this repository, no try is counted, and one card asks. It begins with the
  last line your program printed, so let that say what is wrong. The choices:
  - **Let an agent repair it:** the factory writes a ticket with the output, and one agent starts without the setup. Its
    pull request goes the usual way. The rest waits, and tries the setup again once that is over.
  - **Try again:** once you have put something right. If it fails again, the card says so first, and whether anything had
    changed in the repository.
  - **Start without it:** all agents work without it, until it works again.

  Your own words go to the agent that repairs it. The two other buttons take none.

  Before each try a new branch is brought to the newest default branch; one with work in it, or on GitHub, stays. What a
  failed setup changed is taken away again, so write nothing by hand into a folder while its setup runs. It is tried again
  by itself after half an hour, and the card goes once it works.
- **When it fails on one branch only,** no other work waits and no card asks. To find out, setup runs once more on the
  branch the work goes to, in a folder of its own. If it works there, the session starts without it: it merges that branch
  first, or repairs what its own branch broke. A pull request of the factory's is repaired so before its review, unless
  setup works after all when it is tried again; the review of anybody else's says which tests it couldn't run.
- **Git hooks:** let setup install them, with `pre-commit install`, `prek install --scope repo`, husky or a script of your
  own. They go into the clone, so they hold for all its folders. The factory's own hook, which refuses a push to any other
  branch, runs first and then calls yours; no session can install over it. To delete a clone by hand, first
  `chmod -R u+w` its `.git` folder.
- **A change to `.factory/`** passes the review only with a reason, like every change to a check.
- **For a stranger's pull request** neither runs.
- **The names** come from the folder, so two side by side hardly ever share one. That is likely, not certain.
- **When the folder goes,** containers and databases that carry its name go too, and on Linux the programs of its
  session are ended. On a Mac those go on running, since nothing there tells whose they are.

## `.factory/look-twice`

Name here what must not go wrong, such as payments or signing in. When a pull request that passed its review changes one of
these files, a second agent looks at it for mistakes with security and money alone, before it can be merged.

A line that begins with `ask` names what you are asked about: a pull request that changes such a file is never merged
without your yes, also with "By itself". The card names the file and shows the lines that changed, ten at most.

```
# A folder with all below it, a file wherever it lies, or many by a star
src/pay
tokens.py
*.sql

# You are asked before these are merged
ask VERSION
ask prices/*.csv
```

- **A line with `ask` asks for no second look.** For both, write the file twice, with `ask` and without.
- **`ask **` is the whole repository.** There all goes as with "Ask me": finished work goes out together, and one yes is
  for all of it.
- **It counts as it stands on the default branch.** A pull request can't take itself out of it, and one that changes this
  file always needs your yes.
- **A line that means no file** stands as a warning at the repository in the settings, and so does `ask` with nothing
  behind it.
- **If the file can't be read as a list** (a link, more than 200 lines), the second agent looks at every change, you are
  asked before every merge, and the settings say why.
