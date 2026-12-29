# Settings

They hold for all repositories of a factory. Each row saves by itself. The page has few rows; what else can be set
stands in [a file](#as-files).

**Not as shipped**, at the top, shows what differs from a new factory. **Back to shipped** there takes all of it back at
once: your own instructions, and the model, time and skills chosen for a single step. It says first what goes, and asks.
The factory's model, your repositories, the folder, sets of skills, private words and loops of your own stay.

![The settings](pictures/settings-desktop-light.png)

| Setting | As shipped | What it does |
|:--|:--|:--|
| Repositories | none | which ones are worked on; each shows what its last check found |
| Folder for the clones | none | the machine and the folder; each repository gets one of its own in it |
| Model | Pi's default for new sessions | which model the agents think with, and how hard; without one no agent can start |
| How much Factory does by itself | Ask me | "Ask me": a card before each merge. "By itself": it merges when checks are green and the review passed |
| Steps | as below | which model works on each step, how long, and what it is told |
| Label | `factory` | which issues are built, and which pull requests of yours are repaired and merged |
| Pictures on GitHub | on | whether what a review saw stands on the pull request, for each private repository; in a public one it never does |
| Chats here hand their work to Factory | on | chats in the factory's project write tickets instead of changing code |
| Private words | none | such as the names of clients: Factory keeps them out of what it pushes and posts in a public repository |
| Delete sessions after | 3 days | a session leaves the list of chats once its agent is done, and is deleted this long after its piece of work is done |

### What always asks

Also with "By itself" a card asks you before the merge when a pull request

- has no checks at all;
- may bring a new package: a lock file with a name that wasn't in it (`package-lock.json`, `npm-shrinkwrap.json`,
  `uv.lock`, `*.py.lock`, `poetry.lock`), any change of another lock file, such as `Cargo.lock`, or of one whose lines
  GitHub doesn't give, or a new line in a `requirements` file. A newer version of packages that are there already doesn't
  ask. [Not every package is seen](safety.md#new-packages);
- changes where packages come from or what they may run while they are installed: `.npmrc`, `.yarnrc.yml`,
  `pnpm-workspace.yaml`, `pip.conf`, `uv.toml` or `.gitmodules`;
- changes a workflow or anything else in `.github/`, its folder `.factory`, who has to approve (`CODEOWNERS`), what the
  search for secrets passes over (`.gitleaks.toml`), or the tools and skills that agents get there (`.agents/`, `.pi/`,
  `.mcp.json`);
- leaves less checked than before: with fewer tests, a silenced check, other settings of the checks, or other rules for
  agents in `AGENTS.md` or `CONTRIBUTING.md`. In a private repository a second agent says whether that is so, and has to
  name what still catches the same mistake; you find it under "Steps". Of the rules it settles only what tells how to
  build, test, write or find something in this repository; anything else there is yours. The card comes where it finds
  less, or isn't sure. In a public repository it always comes;
- changes a file that the repository names with `ask` in [`.factory/look-twice`](your-repository.md#factorylook-twice);
- has an open comment on a line by somebody without write access;
- has a review that told you something in private.

For a package the card names what is new, with as much of the review's reason for it as fits. An update by Dependabot
doesn't ask for its packages here: you were asked before an agent tried it, in every repository.

### What holds finished work back

In a private repository one of the factory's pull requests is open at a time. While you have to let it in, the finished
work behind it waits: it is a draft, it needs an approval, or, with "Ask me" or `ask **`, its card asks "Merge?". With
"By itself" such a card is about that one change, and holds nobody up. While five finished pieces wait, nothing new is
begun in that repository; in a public one five open cards that ask "Merge?" count the same. There is no setting for it: [an
issue](work.md#an-issue) says how to get past it.

## How many agents work at once

There is no setting for it. Factory starts as many as the machine they work on can carry, ten at most, over all
repositories. An agent that waits for your answer takes no place.

It looks at the free memory and disk, and at how long programs wait for memory and processors. It starts one agent after
the other, the next one half a minute after the one before began. That one hardly shows in those figures by then, so
what it may still need of memory and disk is counted from its start, as below; the processors show it after about a
minute. A repository's long setup holds up nobody. Processors that only others keep busy hold the first one up for ten
minutes at most. On a machine that doesn't say how much memory is free, such as a Mac, two work at once. A line of the
Board that waits says why, with the figure.

What has to be free grows with the agents at work, since an agent reads for a while before its tests take their memory:

- **Memory:** 1 GB for the machine, and a share for each agent at work and for the new one. The share is the machine's
  memory divided by its processors, but 2 GB at most: 1 GB with 8 GB and 8 processors, 2 GB with 32 GB and 8.
- **Disk:** 3 GB for the machine, and 1 GB for each agent that may still be bringing its packages: one whose setup runs,
  or that began in the last ten minutes. A folder for new work is made only while the disk has that room, and none with
  fewer than 40,000 inodes free.

Where no agent works, one starts while 1 GB of memory and 3 GB of disk are free.

## Steps

**Every step** holds for coding, reviewing, the second look and shipping. Each of them can say otherwise, and
what it leaves open is as in every step.

| | As shipped | What it does |
|:--|:--|:--|
| Model | the one above | which model its agents think with, and how hard |
| Longest time | 4 hours | an agent that takes longer is stopped; waiting for you doesn't count |
| Tries | 2 | how often a piece of work is tried before it steps aside for some hours; the same for all steps |
| Instruction | the shipped text | what its agents are told; yours replaces it |

For example, the review can have a stronger model than the building.

When an update brings a new text for a step where you have your own, yours stays, and the difference stands under **Not
as shipped**.

## Skills

A skill is a text that says how something is done, such as how you write tests. Skills come in sets: a set is a git
repository with a folder for each skill and a `SKILL.md` in it. Add one by its name on GitHub, such as `acme/skills`. The
user the agents work as has to be able to read it.

Each skill of a set reaches an agent in one of three ways:

- **Always:** `factory.json` names it for the step. The agent gets its whole text in its first message.
- **Where it fits:** the skill names files itself, as `paths` in the head of its `SKILL.md`, such as `"**/manage.py"`.
  Every agent in a repository with one of them gets it, too. Claude Code reads the same list.
- **Offered:** the agent is told its name, what it is for and where it stands, and reads it when it needs it.

Agents that work on a public repository get skills from public sets alone. If a step always reads one that only a
private set has, the work waits there, and the page says why.

When two sets have a skill of the same name, the page says so, and agents get the one of the upper set.

A skill can name others it needs, as `requires` in the head of its `SKILL.md`; they come along.

If a skill that a step always reads is missing or broken, or one it needs, the agent doesn't start. The work waits and
goes on once that is put right; all other work goes on. The page, the Board and the status line say so, but no card in
your Inbox. A skill that names files itself and can't be had whole never holds work up: it is only offered, or its row
in the settings says what is wrong. A stranger's pull request is reviewed without skills, since that agent can open no
file.

**A set stays at the commit you took.** "Look for a newer one" tells which skills would change, which would have to be
read elsewhere than now, and which could no longer be used, and nothing changes before you take it. Only commits on the
default branch of the set are taken: GitHub also hands out those of a stranger's pull request. Look at the changes
first, and take only sets you trust: they steer your agents. What you set here doesn't outrank the rules that are
shipped, nor a repository's own `AGENTS.md`.

Under **More**, **Steps** on its line of the Board you see which skills each agent of a piece of work had, and from which
commit.

## As files

**Save as files** gives you an archive: `factory.json` with the settings and how each loop is set, and a file for each
text that is your own. Keep it before an update, compare two factories, or set up another one the same way.

**Read from files** shows first what would change, line by line. Nothing changes before you say so. A file may hold a
single value: what it leaves out stays as it is.

Some values have no row on the page, only a key in `factory.json`:

| What | Key, with an example |
|:--|:--|
| Skills the agents of a step always read; `default` is every step | `"steps": { "review": { "skills": ["style"] } }` |
| Which set counts when two have a skill of the same name: the one named first | `"skillSets": [{ "repository": "acme/skills", … }, …]` |

So this file, read in, has every review read the skill `style`, and changes nothing else:

```json
{ "format": "souliane.factory", "version": 1, "steps": { "review": { "skills": ["style"] } } }
```

What is set there stands on the line of its step, and under **Not as shipped**. To take back that one value alone, read
in a file with the old one.

The machine, the folders, every sign-in and the list of your private words stay out. The names of the repositories go in
only when you say so, and with them the skills, since a set of skills is a repository, too. Your own texts go in as they
are; if a private word stands in one, the page names it first.

Deleting a factory deletes its settings, too. So save them as files first, and note your private words.

## How well it does

The score card shows this month beside the one before: what was merged, how long it took, how often the first review
passed, what came back, and what it cost as far as the providers say. It is no grade; small numbers say little.

## From the command menu

On any page: **Factory: pause all…**.

## From a session

Ask the agent in any session how the factory stands, or write `@Factory` in a message. A chat in the factory's project
also writes [a ticket](work.md#a-ticket-for-many-repositories) when you tell it to.
