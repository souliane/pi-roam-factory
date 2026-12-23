# Settings

They hold for all repositories of a factory. Each row saves by itself, and what isn't as shipped can be taken back.

![The settings](pictures/settings-desktop-light.png)

| Setting | As shipped | What it does |
|:--|:--|:--|
| Repositories | none | which ones are worked on; each shows what its last check found |
| Folder for the clones | none | the machine and the folder; each repository gets one of its own in it |
| Model | Pi's default for new sessions | which model the agents think with, and how hard; without one no agent can start |
| Agents at once | 2 | together, over all repositories |
| Look before building | off | an agent looks whether an issue or a ticket still makes sense before another one builds it; it stands under "Steps" |
| Steps | as below | which model works on each step, how long, and what it is told |
| Merging | Ask me | a card before each merge, or "Merge by itself" when checks are green and the review passed |
| Label | `factory` | which issues are built, and which pull requests of yours are repaired and merged |
| How often | 5 minutes | how often each loop looks at GitHub |
| Pictures on GitHub | on in private repositories | whether what a review saw stands on the pull request, for each repository |
| Chats here hand their work to Factory | on | chats in the factory's project write tickets instead of changing code |
| Private words | none | such as the names of clients: they never get into a public repository |
| Delete sessions after | 3 days | when a piece of work is done, its sessions leave the lists; after this time they are deleted |

"Merge by itself" still asks when a pull request has no checks at all, when it makes the checks themselves weaker, or
when it changes what agents are told or given in that repository (`AGENTS.md`, `.agents/`, `.pi/`, `.mcp.json`).

## Steps

**Every step** holds for checking, coding, reviewing and shipping. Each of them can say otherwise, and what it leaves
open is as in every step.

| | As shipped | What it does |
|:--|:--|:--|
| Model | the one above | which model its agents think with, and how hard |
| Longest time | 4 hours | an agent that takes longer is stopped; waiting for you doesn't count |
| Tries | 2 | how often a piece of work is tried before a card says that it is stuck; the same for all steps |
| Skills | none | what its agents have to read before they begin (see below) |
| Instruction | the shipped text | what its agents are told; yours replaces it |

For example, the review can have a stronger model than the building.

When an update brings a new text for a loop where you have your own, a card asks which one to keep.

## Skills

A skill is a text that says how something is done, such as how you write tests. Skills come in sets: a set is a git
repository with a folder for each skill and a `SKILL.md` in it. Add one by its name on GitHub, such as `acme/skills`. The
user the agents work as has to be able to read it. No real agent has worked with a set yet, only those of our tests.

Each skill of a set reaches an agent in one of three ways:

- **Always:** you ticked it for the step. The agent gets its whole text in its first message.
- **Where it fits:** the repository has a file you named for it, such as `manage.py`. Then every agent there gets it, too.
  This is shipped for two skills: `ac-python` where there is a `pyproject.toml`, `ac-django` where there is a `manage.py`.
- **Offered:** the agent is told its name, what it is for and where it stands, and reads it when it needs it.

With several sets, their order counts: of two skills with one name, agents get the one of the upper set. "Move up"
changes it.

A skill can name others it needs, as `requires` in the head of its `SKILL.md`; they come along.

If a skill that has to be read is missing or broken, the agent doesn't start. The work waits, the page says why, and it
goes on once that is put right. All other work goes on. A stranger's pull request is reviewed without skills, since that
agent can open no file.

**A set stays at the commit you took.** "Look for a newer one" tells which skills would change, and nothing changes before
you take it. Only commits on the default branch of the set are taken: GitHub also hands out those of a stranger's pull
request. Look at the changes first, and take only sets you trust: they steer your agents. What you set here doesn't
outrank the rules that are shipped, nor a repository's own `AGENTS.md`.

Under **More**, **Steps** on its line of the Board you see which skills each agent of a piece of work had, and from which
commit.

## As files

**Save as files** gives you an archive: `factory.json` with the settings and how each loop is set, and a file for each
text that is your own. Keep it before an update, compare two factories, or set up another one the same way.

**Read from files** shows first what would change, line by line. Nothing changes before you say so.

The machine, the folders and every sign-in stay out. The names of the repositories go in only when you say so, and with
them the skills, since a set of skills is a repository, too. The same goes for your private words. In a public settings
repository, private repositories, sets that may be private and the skills of those are never proposed.

## When a factory is deleted

A factory keeps a copy of its settings beside the clones, in the folder `.factory-settings`, written anew after each
change. It holds the same files, with the names of the repositories and your private words. Only the user the agents work
as can open it, so the agents could read it too.

The copy stays when the factory is deleted; tickets and the history go with it. A new factory with the same folder says
that settings from before are here, and shows each of them before you take them over. To be rid of the copy, delete that
factory's folder in `.factory-settings`.

## In a repository

A repository of yours can hold the same files. Under **As code**, name it as **The factory's repository**, press
**Propose to the repository**, and merge the pull request. From then on:

- Once an hour the factory looks at what was merged there, and one card asks: take all, choose, or keep yours. Nothing
  changes before you answer, and what you refused is asked again only when it changes there again.
- What you change in the settings stays, and can be proposed back as a pull request.
- A pull request in that repository never merges by itself.
- A file with a mistake changes nothing: the settings name the line and what to write there.

Whoever may merge there proposes what your agents are told. So read a changed instruction before you take it over.

## How well it does

The score card shows this month beside the one before: what was merged, how long it took, how often the first review
passed, what came back, and what it cost as far as the providers say. It is no grade; small numbers say little.

## From the command menu

On any page: **Write a ticket…** and **Factory: pause all…**.

## From a session

Ask the agent in any session how the factory stands, or write `@Factory` in a message.
