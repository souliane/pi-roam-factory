# The engine

This is the part of the factory that decides. It reads a repository on GitHub, works out what should happen next, and does
what no agent should do: it posts reviews and merges. It is also the only part that starts programs on the factory's
machine, so what reads or writes there and on GitHub for the settings, the skills and the chats lies here, too. What people
see and the sessions agents work in belong to the rest of the plugin.

- One call, `tick(run, input)`, for one repository and one loop. It keeps nothing: the plugin stores what comes back and
  gives it again at the next tick.
- `run` starts a program on the factory's machine. The engine reaches nothing else: `gh`, `git`, and small programs for
  folders and for what a session left running.
- What could not be read is an error (`Trouble`) with a sentence for a person. It is never "nothing to do".

## How one tick goes

1. `look.ts` asks GitHub, through the questions in `github.ts`.
2. `decide.ts` takes each issue, ticket or pull request through the table in `flow.ts`. It touches nothing outside: the
   same input always gives the same decision.
3. `tick.ts` carries out the engine's own part: it posts reviews (`review.ts`), merges, and makes the sessions' folders
   (`worktree.ts`).
4. The rest goes to the plugin as actions: start a session, ask a person, take a card back, stop a session.

| File | What is in it |
|:--|:--|
| `flow.ts` | The table: every step a piece of work can take. Start here. |
| `case.ts` | The questions the table asks, such as "it may be merged". |
| `shapes.ts` | What goes in and what comes out. |
| `things.ts` | What is read from GitHub. |
| `reports.ts`, `pass.ts` | What a session handed in, and what a review must hold before it counts. |
| `words.ts`, `cards.ts` | The sentences on the Board, and the questions people are asked. |
| `identity.ts` | What a piece of work is called: key, kind, branch. |
| `facts.ts` | What a session is told about its work. |
| `groundwork.ts` | What is found out and decided about a wish before anyone builds it. |
| `privacy.ts`, `push-guard.ts` | What must never get onto GitHub. |
| `visible.ts`, `pictures.ts` | What people see of a change, and the pictures of it on GitHub. |
| `weakened.ts` | What a change makes weaker about its own checks. |
| `red-main.ts` | The default branch when its checks fail. |
| `own-names.ts` | What keeps two sessions apart, and the end of what they left running. On a Mac nothing is ended: no program there tells its environment. |
| `replies.ts` | Posts what a repair answers to findings, and the new text of a pull request. |
| `description.ts` | When the text of a pull request that the factory opened is replaced. |
| `cancelled.ts` | Runs a check once more that was only cancelled. |
| `cleanup.ts` | What happens to the folders and branches of finished work. |
| `marks.ts` | The hidden comments that find a posted review again. |
| `check.ts`, `repositories.ts` | Is everything there for a repository, and which ones are there? |
| `agents-user.ts` | What the user the agents work as may do on the machine besides. |

What it stands on, for the machine and for GitHub:

| File | What is in it |
|:--|:--|
| `run.ts`, `gh.ts` | The one way to start a program, and the one place that starts `gh` and `git`. |
| `questions.ts`, `answer.ts` | The questions to GitHub as they are sent, and its answers, where a missing field is an error. |
| `github.ts`, `pull.ts`, `people.ts` | What is read from GitHub, one pull request out of it, and who may write. |
| `worktree.ts`, `guard.ts` | The clone with a folder for each piece of work, and the git hooks that refuse a push there. |
| `provision.ts` | Runs a repository's own `.factory/setup` and `.factory/teardown`. |
| `trouble.ts`, `time.ts` | An error a person can read, and how long a day is. |

What decides nothing, and works for other parts of the plugin:

| File | What is in it |
|:--|:--|
| `code-repository.ts` | Reads a factory's settings from a repository, and proposes others there. |
| `settings-copy.ts` | The copy of the settings beside the clones. |
| `read-work.ts` | An issue or a pull request as an agent in a chat reads it. |
| `skill-set.ts`, `skill-head.ts` | A set of skills as a git repository, and the head of a skill's file. |
| `skill-needs.ts`, `skills-for.ts` | Which skills a session gets, and why each. |
| `flow-text.ts`, `write-flow.ts`, `flow.generated.ts` | The table below as text, as a picture and as data for the page. |

## The table

A piece of work is in one state; `found` is the start. The first row that fits is taken, then the table is asked again
until none fits. What has no row can't happen.

<!-- flow -->

### An issue or a ticket

```mermaid
stateDiagram-v2
  [*] --> found
  closed --> found: it is an issue again
  merged --> found: it was reopened after the merge
  found --> stuck: it is the repair of main and nobody was asked
  found --> proposed: its pull is open
  found --> asked: an outsider wrote it and few are asked about
  found --> checking: it is to be checked and an agent may start
  found --> building: it needs no check and an agent may start
  checking --> stuck: a person stopped it / the session ended / GitHub or git refused
  checking --> found: its text changed / the check says go / tries are left
  checking --> asked_to_build: the check doubts
  asked_to_build --> found: its text changed / a person says yes / a person wants it as written
  asked_to_build --> proposed: its pull is open
  asked_to_build --> declined: a person says no
  asked --> found: what was shown changed / a person says yes
  asked --> declined: a person says no
  building --> proposed: its pull is open / a pull request was handed in
  building --> merged: its pull was merged
  building --> stuck: a person stopped it / an issue needs nothing / the session ended / GitHub or git refused
  building --> closed: a ticket needs nothing
  building --> found: tries are left
  proposed --> stuck: GitHub or git refused / its pull is gone
  proposed --> merged: its pull was merged
  stuck --> proposed: its pull is open
  stuck --> found: a person says yes
  stuck --> declined: a person says no
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| found, asked, checking, asked-to-build, building, proposed, stuck, declined | closed or taken back | its pull was merged | merged |  |
| found, asked, checking, asked-to-build, building, proposed, stuck, declined | closed or taken back |  | closed |  |
| closed | seen open | it is an issue again | found | count from zero |
| merged | seen open | it was reopened after the merge | found | count from zero |
| found | Coding is due | it is the repair of main and nobody was asked | stuck | ask a person |
| found | Coding is due | its pull is open | proposed |  |
| found | Coding is due | an outsider wrote it and few are asked about | asked | ask a person |
| found | Coding is due | it is to be checked and an agent may start | checking | start a session |
| found | Coding is due | it needs no check and an agent may start | building | start a session |
| checking | the session ended | a person stopped it | stuck | ask a person |
| checking | the session ended | its text changed | found | count from zero |
| checking | the session ended | the check says go | found | count from zero |
| checking | the session ended | the check doubts | asked-to-build | ask a person |
| checking | the session ended | tries are left | found | count a try |
| checking | the session ended |  | stuck | count a try, ask a person |
| asked-to-build | seen open | its text changed | found | count from zero |
| asked-to-build | seen open | its pull is open | proposed | count from zero |
| asked-to-build | a person says yes |  | found | count from zero |
| asked-to-build | a person wants it as written |  | found | count from zero |
| asked-to-build | a person says no |  | declined |  |
| asked | seen open | what was shown changed | found |  |
| asked | a person says yes |  | found |  |
| asked | a person says no |  | declined |  |
| building | the session ended | its pull is open | proposed | count from zero |
| building | the session ended | its pull was merged | merged |  |
| building | the session ended | a person stopped it | stuck | ask a person |
| building | the session ended | a pull request was handed in | proposed | open the pull request, count from zero |
| building | the session ended | a ticket needs nothing | closed |  |
| building | the session ended | an issue needs nothing | stuck | ask a person |
| building | the session ended | tries are left | found | count a try |
| building | the session ended |  | stuck | count a try, ask a person |
| checking, building, proposed | GitHub or git refused |  | stuck | ask a person |
| proposed | seen open | its pull was merged | merged |  |
| proposed | seen open | its pull is gone | stuck | ask a person |
| stuck | seen open | its pull is open | proposed | count from zero |
| stuck | a person says yes |  | found | count from zero |
| stuck | a person says no |  | declined |  |

### A pull request

```mermaid
stateDiagram-v2
  [*] --> found
  closed --> found: seen open
  found --> found: the head moved
  findings --> found: the head moved / nothing is left to repair
  ready --> found: the head moved
  asked_to_merge --> found: the head moved
  merging --> found: the head moved
  stuck --> found: the head moved / a person says yes
  declined --> found: someone trusted moved the head
  found --> asked: an outsider wrote it and its checks are fine
  found --> reviewing: its checks are fine and an agent may start
  found --> findings: it is ours and broken
  asked --> found: what was shown changed / a person says yes
  asked --> declined: a person says no
  reviewing --> found: the head moved / tries are left
  reviewing --> findings: only its own setup fails / the review found something
  reviewing --> stuck: a person stopped it / the review found a weakness / the review tells of others work / the session ended / GitHub isn't ready for it yet / GitHub or git refused
  reviewing --> ready: the review passed
  findings --> stuck: it is ours and had all its rounds / it is ours and was sent back at the same commit / GitHub or git refused
  findings --> fixing: it is ours and an agent may start
  fixing --> found: the head moved / everything is repaired or answered
  fixing --> stuck: a person stopped it / the session ended / GitHub or git refused
  fixing --> findings: tries are left
  ready --> findings: it is ours and needs work
  ready --> merging: it may be merged without asking
  ready --> asked_to_merge: it may be merged
  asked_to_merge --> ready: it may not be merged
  asked_to_merge --> merging: a person says yes
  asked_to_merge --> declined: a person says no
  merging --> ready: seen open / tries are left
  merging --> stuck: GitHub isn't ready for it yet / GitHub or git refused
  stuck --> findings: it is ours and needs work / a weakness is known
  stuck --> ready: it passed and the owner knows
  stuck --> declined: a person says no
  ready --> stuck: GitHub or git refused
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| found, findings, ready, asked-to-merge, merging, stuck, asked, reviewing, fixing, declined | merged on GitHub |  | merged |  |
| found, findings, ready, asked-to-merge, merging, stuck, asked, reviewing, fixing, declined | closed or taken back |  | closed |  |
| closed | seen open |  | found | count from zero |
| found, findings, ready, asked-to-merge, merging, stuck | seen open | the head moved | found | count from zero |
| declined | seen open | someone trusted moved the head | found | count from zero |
| found | Reviewing is due | an outsider wrote it and its checks are fine | asked | ask a person |
| found | Reviewing is due | its checks are fine and an agent may start | reviewing | start a session |
| found | Shipping is due | it is ours and broken | findings |  |
| asked | seen open | what was shown changed | found |  |
| asked | a person says yes |  | found |  |
| asked | a person says no |  | declined |  |
| reviewing | the session ended | the head moved | found | count from zero |
| reviewing | the session ended | only its own setup fails | findings |  |
| reviewing | the session ended | a person stopped it | stuck | ask a person |
| reviewing | the session ended | the review found a weakness | stuck | post the review, ask a person |
| reviewing | the session ended | the review tells of others work | stuck | post the review, ask a person |
| reviewing | the session ended | the review passed | ready | post the review |
| reviewing | the session ended | the review found something | findings | post the review |
| reviewing | the session ended | tries are left | found | count a try |
| reviewing | the session ended |  | stuck | count a try, ask a person |
| reviewing | GitHub isn't ready for it yet | tries are left | found | count a try |
| reviewing | GitHub isn't ready for it yet |  | stuck | count a try, ask a person |
| findings | seen open | nothing is left to repair | found |  |
| findings | Shipping is due | it is ours and had all its rounds | stuck | ask a person |
| findings | Shipping is due | it is ours and was sent back at the same commit | stuck | ask a person |
| findings | Shipping is due | it is ours and an agent may start | fixing | start a session |
| fixing | the session ended | the head moved | found | count a round |
| fixing | the session ended | everything is repaired or answered | found | count a round |
| fixing | the session ended | a person stopped it | stuck | ask a person |
| fixing | the session ended | tries are left | findings | count a try |
| fixing | the session ended |  | stuck | count a try, ask a person |
| ready | Shipping is due | it is ours and needs work | findings |  |
| ready | Shipping is due | it may be merged without asking | merging | merge exactly this commit |
| ready | Shipping is due | it may be merged | asked-to-merge | ask a person |
| asked-to-merge | seen open | it may not be merged | ready |  |
| asked-to-merge | a person says yes |  | merging | merge exactly this commit |
| asked-to-merge | a person says no |  | declined |  |
| merging | seen open |  | ready |  |
| merging | GitHub isn't ready for it yet | tries are left | ready | count a try |
| merging | GitHub isn't ready for it yet |  | stuck | count a try, ask a person |
| stuck | a person says yes | it is ours and needs work | findings | count from zero |
| stuck | a person says yes | it passed and the owner knows | ready |  |
| stuck | a person says yes | a weakness is known | findings | count from zero |
| stuck | a person says yes |  | found | count from zero |
| stuck | a person says no |  | declined |  |
| reviewing, findings, fixing, ready, merging | GitHub or git refused |  | stuck | ask a person |

<!-- /flow -->

## Rules worth knowing

- **Whose pull requests are repaired and merged:** those on a branch `factory/…` opened by the account signed in to `gh`,
  and those with the label. Never one from a fork.
- **An outsider** is anybody whose account can't write to the repository, every bot, and a deleted account. A yes holds for
  the text and the commit that were shown; a change asks again. Comments of outsiders reach no agent, but an open one
  holds back the merge. Nothing of an outsider's change is run in its review, and it is never merged by the factory.
- **A look before building**, where the setting is on: a short session looks whether the wish still makes sense, in a folder
  of its own whose pushes are refused. Without doubts the building starts at once; with doubts a card asks, and
  what a person answers there wins over the text, for the builder and the reviewer. It holds for exactly the text that was
  read. One about an outsider's wish hears of no ticket.
- **A verdict** counts only from a run the plugin recorded as a review of exactly this head. The hidden mark in a posted
  review only keeps it from being posted twice.
- **A review** starts when the checks of a commit are green or there are none, one at a time for a pull request. A pass
  counts only with everything asked for done, and with a test that fails without the change or a reason why there is none.
- **A merge** names the head that was reviewed, so GitHub refuses it when somebody has pushed since. In the repository that
  holds the factory's settings every merge is asked for, since what is merged there tells the agents what to do.
- **No checks** on a head is not green: it always asks.
- **Clean-up:** finished work loses its folders and its local branch at once, and after a merge its `factory/…` branch on
  GitHub, if nobody pushed to it since. What is not on GitHub is kept for the days in the settings. What is still there
  stands in the item's `leftovers`, and every tick tries again until that is empty.
- **Nothing private in public:** sessions have no way of their own to write on GitHub. They hand in the text of a pull
  request, their answers and their reviews, and the engine posts them after a look for secrets, for words of the private
  list and for passages of a ticket (`privacy.ts`). A weakness that a review finds goes to the owner's card only. A git
  hook looks at every push in the same way (`push-guard.ts`). It is a net against mistakes, not a lock: whoever wants to
  get round it, with `--no-verify` or `gh api`, can.
- **Weaker checks** are found by code (`weakened.ts`): tests that go, checks that are silenced, settings, workflows and
  rules that change. Each needs a reason in the review, and the merge is always asked for.
- **A red default branch** is asked about once, and nothing is merged into it until it is green.
- **Dependabot** is no outsider. Its text is left out all the same, since other projects wrote it.
- **Names of its own:** each session's folder has a name, 20 ports and a database (`own-names.ts`). What still runs under
  them ends when the folder goes.
- **Tries and rounds:** two sessions without a result (a setting), or three rounds of repairs, and a person is asked.

## Add a rule

1. Write the test first, in `test/engine/code-loop.test.ts`, `review-loop.test.ts` or `ship-loop.test.ts`. `Shop` there plays
   GitHub and the rest of the plugin.
2. Add the question to `case.ts`. Its name is the text in the table, so make it a sentence.
3. Add the row to `flow.ts`, above the rows it should win against.
4. Run `npm run flow`. It writes the table into this file and its short form into `docs/blueprint.md`; a test compares
   them.
