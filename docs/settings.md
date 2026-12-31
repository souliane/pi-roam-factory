# Settings

They hold for all repositories of a factory. Each row saves by itself. The page has few rows; what else can be set
stands in [a file](#as-files).

**Not as shipped**, at the top, shows what differs from a new factory. **Back to shipped** there takes all of it back at
once: your own instructions, and the model and time chosen for a single step. It says first what goes, and asks.
The factory's model, your repositories, the folder, sets of skills, private words and loops of your own stay.

![The settings](pictures/settings-desktop-light.png)

| Setting | As shipped | What it does |
|:--|:--|:--|
| Repositories | none | which ones are worked on; each shows what its last check found |
| Folder for the clones | none | the machine and the folder; each repository gets one of its own in it |
| Model | Pi's default for new sessions | which model the agents think with, and how hard; without one no agent can start |
| How much Factory does by itself | Ask me | "Ask me": a card before each merge. "By itself": it merges when checks are green and the review passed, also what asked "Merge?" already and has nothing left to ask |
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
  search for secrets passes over (`.gitleaks.toml`, `.gitleaksignore`), or the tools and skills that agents get there
  (`.agents/`, `.pi/`, `.mcp.json`);
- leaves less checked than before: with fewer tests, a silenced check, other settings of the checks, or other rules for
  agents in `AGENTS.md` or `CONTRIBUTING.md`. In a private repository a second agent says whether that is so, and has to
  name what still catches the same mistake; you find it under "Steps". Of the rules it settles only what tells how to
  build, test, write or find something in this repository; anything else there is yours. A test that goes because your
  issue or ticket orders it isn't less: the agent quotes the sentence, and its review on GitHub names it
  ([what holds that](safety.md#what-this-doesnt-cover)). The card comes where it finds less, or isn't sure. In a public
  repository it always comes;
- changes a file that the repository names with `ask` in [`.factory/look-twice`](your-repository.md#factorylook-twice);
- has an open comment on a line by somebody without write access;
- has a review that told you something in private.

For a package the card names what is new, with as much of the review's reason for it as fits. An update by Dependabot
doesn't ask for its packages here: you were asked before an agent tried it, in every repository.

### What holds finished work back

In a private repository one of the factory's pull requests is on its way at a time; one that is being repaired holds
nobody up. While you have to let it in, the finished work behind it waits: it is a draft, it needs an approval, or, with "Ask me" or `ask **`, its card asks "Merge?". With
"By itself" such a card is about that one change, and holds nobody up. While five finished pieces wait, nothing new is
begun in that repository; in a public one five open cards that ask "Merge?" count the same. There is no setting for it: [an
issue](work.md#an-issue) says how to get past it.

## How many agents work at once

There is no setting for it. Factory starts as many as the machine they work on can carry, over all repositories. An
agent that waits for your answer takes no place.

It looks at the free memory and disk, at how long programs wait for memory, and at the machine's load. It starts one
agent after the other, the next one half a minute after the one before began. That one hardly shows in those figures by
then, so what it may still need of memory and disk is counted from its start, as below; the load shows it after about a
minute. A repository's long setup holds up nobody. On a machine that doesn't say how much memory is free, such as a Mac,
two work at once. A line of the Board that waits says why, with the figure.

**One processor stays free:** nobody new begins while the load of the last minute, or of the last five, is at the number
of the machine's processors less one, or over it; with one or two processors, at half of them. So 7 of 8, 3 of 4, 1 of
2. The load is that of the whole machine, also inside a container, and counts every program that runs or waits for a
processor or the disk, also one that gives way to others. So a single command with eight workers on two processors holds
the next agent up for as long as it runs, and after a burst of tests it takes some minutes until one begins. An agent
that works is never stopped for it. The waiting line says what the load is over, so that it holds still: that limit,
doubled as often as the load of the last five minutes has it, such as "load over 14 on 8 processors".

What has to be free grows with the agents at work, since an agent reads for a while before its tests take their memory:

- **Memory:** 1 GB for the machine, and a share for each agent at work and for the new one. The share is the machine's
  memory divided by its processors, but 2 GB at most: 1 GB with 8 GB and 8 processors, 2 GB with 32 GB and 8.
- **Disk:** 3 GB for the machine, and 1 GB for each agent that may still be bringing its packages: one whose setup runs,
  or that began in the last ten minutes. A folder for new work is made only while the disk has that room, and none with
  fewer than 40,000 inodes free.

Where no agent works on a machine, one starts however high its load is, so that a busy neighbour can't stop all work:
it takes 1 GB of free memory and 3 GB of free disk.

## How the machine is shared

There is no setting for this either. Each shell command of an agent, the factory's or a loop's, runs at the lowest
priority and on a part of the processors:

- Before it begins, it looks for a fifth of a second how busy each processor is. One that was busy less than half of
  that time is free.
- The command gets half of the free ones, rounded up, by chance among them, and never fewer than two. Where fewer are
  free, the rest are busy ones: it never waits. On an idle machine with 8 processors that is 4.
- A test runner, a build or a browser that asks how many processors it may use is told that number, and starts that many
  workers. One that is given a number (`-n 8`), or counts all processors of the machine, such as with Node's
  `os.cpus()`, starts more. They still run on the command's processors only.

A command keeps its processors until it ends, so a long one can take longer than it has to while others get free again.
What it leaves running, such as a server, keeps them too. Not held in are your own commands and those of other sessions,
what a service starts for an agent, such as a container, and a repository's [setup](your-repository.md). Without
`taskset` or `/proc/stat`, as on a Mac, only the priority changes.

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

Pi offers the skills of your sets to the agents, as it offers those of a repository: an agent is told the name of each and
what it is for, and opens those that fit. None gets a skill's text without opening it, and skills can't be chosen for a
step. The shipped instructions have an agent open the skills for the language and the framework before it works; an
instruction of your own doesn't say so unless you write it.

Before an agent starts, Factory puts a link to each set into the folder it starts in, below
`.agents/skills/~factory-sets/`, where Pi looks by itself. Git neither shows it nor takes it into a commit. Of two skills
with one name Pi offers the first: the repository's own, then that of the set whose name comes first.

Agents that work on a public repository get public sets alone: one of which GitHub doesn't say that it is public isn't
given. A stranger's pull request is reviewed without skills, since that agent can open no file.

A set that can't be fetched holds no work up: agents start without it, and the Board says so at the repository until that
loop looks again. So it does where a repository's `.agents/skills` is a link that leads out of the repository: no set is
put there.

**A set stays at the commit you took.** "See what is newer" shows on GitHub what came since, and "Take the newest" takes
what its default branch has at that moment, also what came after you looked. Look first, and take only sets you trust:
they steer your agents. An agent that builds or repairs keeps what it began with; a review that is under way sees the
newer one once the next review begins. A set with a link that leads out of it, or with characters nobody can see in a
Markdown file or in a file's name, isn't taken: Pi also offers a Markdown file with a `description` that lies in no
skill's folder.

## As files

**Save as files** gives you an archive: `factory.json` with the settings and how each loop is set, and a file for each
text that is your own. Keep it before an update, compare two factories, or set up another one the same way.

**Read from files** shows first what would change, line by line. Nothing changes before you say so. A file may hold a
single value: what it leaves out stays as it is.

So this file, read in, gives every review an hour at most, and changes nothing else:

```json
{ "format": "souliane.factory", "version": 1, "steps": { "review": { "minutes": 60 } } }
```

A file from an earlier version may name sets of skills and the skills of a step. They are left out, and it says so.

The machine, the folders, every sign-in and the list of your private words stay out. The names of the repositories go in
only when you say so. Your own texts go in as they are; if a private word stands in one, the page names it first.

Deleting a factory deletes its settings, too. So save them as files first, and note your private words.

## How well it does

The score card shows this month beside the one before: what was merged, how long it took, how often the first review
passed, what came back, and what it cost as far as the providers say. It is no grade; small numbers say little.

## All of it off

**Off**, at the top of the factory's page under "What runs", switches all its loops off at once: nothing new starts, and
agents already at work go on. A chat can switch coding, reviewing and shipping off for you, too.

## From a session

Ask the agent in any session how the factory stands, or write `@Factory` in a message. A chat in the factory's project
also writes [a ticket](work.md#a-ticket-for-many-repositories) when you tell it to.
