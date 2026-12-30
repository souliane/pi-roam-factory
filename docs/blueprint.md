# How it works

How the factory is made, for somebody who sees it for the first time. What it can do, line by line, is in
[`what-it-does.md`](what-it-does.md).

The factory is a plugin for Pi Roam, a server where people and agents work together. It takes a wish, has one agent
build it and another one judge it, and merges what passed. A wish is an issue on GitHub with a label, or a ticket
written in the factory for one or more repositories. [Loops of your own](work.md#a-loop-of-your-own) stand beside it and
have no part in what follows.

## Who does what

```mermaid
flowchart LR
  You -- "tickets, answers, settings" --> Page["The pages and cards<br>show"]
  Page --> Store["The store<br>keeps, and wakes the engine"]
  Store -- "what is known" --> Engine["The engine<br>decides"]
  Engine -- "what to do" --> Store
  Store -- "starts and follows" --> Agents["The sessions<br>build, review, repair"]
  Agents -- "a report" --> Store
  Engine -- "reads, sends, posts, merges" --> GitHub
  Agents -- "push their own branch, if the repository is private" --> GitHub
```

- **The engine decides** ([`plugins/factory/engine/`](../plugins/factory/engine/)). It looks at one repository at a
  time: reads GitHub, moves each piece of work through the table below, and says what is to be done. Pull requests,
  reviews and merges on GitHub are its own doing, and in a public repository every commit, too. It keeps nothing.
- **The agents work.** Each session gets one piece of work, one folder and the few tools it needs. It hands in a report;
  what counts is what GitHub shows afterwards.
- **The store keeps and wakes.** It holds what the engine returned, wakes it when a loop is due, starts the sessions and
  raises the cards. It knows no rule about GitHub.
- **The pages show.** They decide nothing.
- **You decide** about a stranger's text, about a merge unless you leave that to the factory, and when work is still
  stuck after it was tried again by itself.

## The steps

This is the way most work goes. At nearly every step it can also wait for a person, be tried again or be closed. The
whole table, a row for each step that can happen, is in [the engine's
README](../plugins/factory/engine/README.md); both are made from [`flow.ts`](../plugins/factory/engine/flow.ts), and a
test compares them.

<!-- flow -->

### An issue or a ticket

```mermaid
stateDiagram-v2
  [*] --> found
  proposed --> merged: its pull was merged
  found --> proposed: its pull is open
  found --> building: start a session
  building --> proposed: open the pull request
  building --> built: make the one commit
  aside --> found: a person says yes
```

### A pull request

```mermaid
stateDiagram-v2
  [*] --> found
  merging --> merged: merged on GitHub
  found --> ready: say that it was read
  found --> second_look: start a session
  found --> reviewing: start a session
  found --> findings: it is ours and broken
  reviewing --> found: post the review
  second_look --> found: the head moved
  reviewing --> findings: post the review
  second_look --> findings: post the review
  reviewing --> ready: post the review
  second_look --> ready: post the review
  findings --> aside: it is ours and was sent back at the same commit
  findings --> fixing: start a session
  fixing --> built: make the one commit
  fixing --> found: everything is repaired or answered
  fixing --> aside: only its checks turned red meanwhile
  ready --> findings: it is ours and needs work
  ready --> merging: merge exactly this commit
  ready --> asked_to_merge: ask a person
  asked_to_merge --> merging: merge exactly this commit
  aside --> findings: a weakness is known
  aside --> ready: it passed and the owner knows
  aside --> found: a person says yes
```

<!-- /flow -->

A ticket or an issue is "proposed" once it has a pull request, which then goes its own way. A pull request is "found"
again after each repair: the new commit is reviewed like the first.

A third table comes in between, for the factory's own work. What an agent hands in is "built": one commit, on the
machine alone. It is reviewed and repaired there, in the same steps, and sent once it passed. Before each review git tries
whether it still merges into the default branch; where it doesn't, it is repaired first. On GitHub that commit isn't
reviewed a second time: it waits for its checks and for the merge.

In a public repository that keeps private things out; what it doesn't hold is in [how it stays
safe](safety.md#what-gets-into-a-public-repository). In a private one it saves checks: each merge sets the other open pull
requests back, and each has to be checked anew. So only one of the factory's is on its way at a time, and what is
finished is "ready" in a line, also for as long as a person has to let the open one in. One that is in repair is passed,
and brought up to date before its merge. While five wait, nothing new is begun. Up to five go out together, set one onto the other as a row of commits, which git does and no agent: what doesn't fit goes back
to be repaired. That pull request is merged so that each commit stays, and is repaired on GitHub.

## What is kept where

| Where | What | How long |
|:--|:--|:--|
| Pi Roam's database | settings, repositories, tickets | until you remove them |
| | the lines of the Board, with their steps | 30 days after they are done |
| | what the score card counts | about three months |
| Pi Roam's sessions | what an agent read, did and said | three days after the work is done, or as you set it |
| The machine's folder | the clones; beside them a worktree for each piece of work | clones stay, worktrees go with the work |
| | the sets of skills you added, read-only, in `.factory-skills` | until you delete them (`chmod -R u+w` first) |
| GitHub | branches, pull requests, reviews | the factory's branches go after the merge, the rest stays |

It keeps no sign-in. On GitHub it acts with the GitHub CLI of the user its agents work as; the models are Pi Roam's.

## Where the outside begins

| Border | What comes in or goes out | What guards it |
|:--|:--|:--|
| Texts from GitHub | issues, descriptions, comments; anybody can write them | A stranger's issue or pull request needs your yes, and strangers' comments are left out. The rest is handed over marked as data. |
| A stranger's code | pull requests | It is reviewed only after your yes, by an agent that can look and report but has no shell, and never merged. |
| The agents | whatever they were talked into | A short list of tools, a report the server checks, and a git hook that refuses a push to a foreign branch or with a secret in it. For a public repository they aren't signed in and can't push. |
| What is posted | pull requests, reviews, answers | The engine posts them, after looking for secrets, your private words and quotations from a ticket. In a public repository it sends the commits, too, and only what another agent has reviewed here. |
| The machine | everything the agents' user can reach | Nothing in the factory. Give it [a user of its own](safety.md#give-it-a-user-of-its-own). |
| The models | all that an agent reads goes to the provider you chose | Nothing in the factory. Choose the provider accordingly. |

The marks and the instructions make a planted order less likely to work. The git hook and the missing sign-in stop
mistakes; an agent set on it can get round them. What holds lies outside the factory: what the agents' user may do on
the machine, and what its sign-in may do on GitHub, a protected default branch included.
