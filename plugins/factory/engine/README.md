# The engine

This is the part of the factory that decides. It reads a repository on GitHub, works out what should happen next, and does
what no agent should do: it posts reviews and merges. It is also the only part that starts programs on the factory's
machine, so what reads or writes there and on GitHub for the settings, the skills and the chats lies here, too. What people
see and the sessions agents work in belong to the rest of the plugin.

- One call, `tick(run, input)`, for one repository and one loop. It keeps nothing: the plugin stores what comes back and
  gives it again at the next tick.
- Around it: `glance` (`glance.ts`) asks in one question what GitHub shows each loop of many repositories, so that a
  tick is made where that changed, and `goesOn` (`next.ts`) says which loops a tick leaves something to do for.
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

Start with `flow.ts`, the table, and `case.ts`, the questions it asks. Nearly every file says in its first line what it
is for.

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
  building --> found: its author lost write access / tries are left
  found --> stuck: it is the repair of main and nobody was asked
  found --> proposed: its pull is open
  found --> asked: an outsider wrote it and a card may come
  found --> building: an agent may start
  asked --> found: nobody has to be asked any more / what was shown changed and a card may come / a person says yes
  asked --> declined: a person says no
  building --> proposed: its pull is open / a pull request was handed in
  building --> merged: its pull was merged
  building --> stuck: a person stopped it / an issue needs nothing / the session ended / GitHub or git refused / a text must not go onto GitHub
  building --> closed: a ticket needs nothing
  proposed --> stuck: GitHub or git refused / a text must not go onto GitHub / its pull is gone
  proposed --> merged: its pull was merged
  stuck --> proposed: its pull is open
  stuck --> found: a person says yes
  stuck --> declined: a person says no
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| found, asked, building, proposed, stuck, declined | closed or taken back | its pull was merged | merged |  |
| found, asked, building, proposed, stuck, declined | closed or taken back |  | closed |  |
| closed | seen open | it is an issue again | found | count from zero |
| merged | seen open | it was reopened after the merge | found | count from zero |
| building | seen open | its author lost write access | found | count from zero |
| found | Coding is due | it is the repair of main and nobody was asked | stuck | ask a person |
| found | Coding is due | its pull is open | proposed |  |
| found | Coding is due | an outsider wrote it and a card may come | asked | ask a person |
| found | Coding is due | an agent may start | building | start a session |
| asked | seen open | nobody has to be asked any more | found |  |
| asked | seen open | what was shown changed and a card may come | found |  |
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
| building, proposed | GitHub or git refused |  | stuck | ask a person |
| building, proposed | a text must not go onto GitHub |  | stuck | ask a person |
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
  reviewing --> found: its author lost write access / the head moved / it passed once and is sensitive / tries are left
  second_look --> found: its author lost write access / the head moved / tries are left
  fixing --> found: its author lost write access / the head moved / everything is repaired or answered
  found --> asked: an outsider wrote it and its checks are fine / it is an update and its checks are fine
  found --> second_look: it passed once and an agent may look again
  found --> reviewing: its checks allow a review and an agent may start
  found --> findings: it is ours and broken
  asked --> found: nobody has to be asked any more / what was shown changed and a card may come / a person says yes
  asked --> declined: a person says no
  reviewing --> findings: only its own setup fails / the review found something
  second_look --> findings: only its own setup fails / the review found something
  reviewing --> stuck: a person stopped it / the review found a weakness / the review tells of others work / the session ended / GitHub isn't ready for it yet / GitHub or git refused / a text must not go onto GitHub
  second_look --> stuck: a person stopped it / the review found a weakness / the review tells of others work / the session ended / GitHub isn't ready for it yet / GitHub or git refused / a text must not go onto GitHub
  reviewing --> ready: the review passed
  second_look --> ready: the review passed
  findings --> stuck: it is ours and had all its rounds / it is ours and was sent back at the same commit / GitHub or git refused / a text must not go onto GitHub
  findings --> asked: it is an update and few are asked about
  findings --> fixing: it is ours and an agent may start
  fixing --> stuck: a person stopped it / only its checks turned red meanwhile / the session ended / GitHub or git refused / a text must not go onto GitHub
  fixing --> findings: tries are left
  ready --> findings: it is ours and needs work
  ready --> merging: it may be merged without asking
  ready --> asked_to_merge: it may be merged
  asked_to_merge --> ready: it may not be merged
  asked_to_merge --> merging: a person says yes
  asked_to_merge --> declined: a person says no
  merging --> ready: seen open / tries are left
  merging --> stuck: GitHub isn't ready for it yet / GitHub or git refused / a text must not go onto GitHub
  stuck --> findings: it is ours and needs work / a weakness is known
  stuck --> ready: it passed and the owner knows
  stuck --> declined: a person says no
  found --> stuck: GitHub or git refused / a text must not go onto GitHub
  ready --> stuck: GitHub or git refused / a text must not go onto GitHub
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| found, findings, ready, asked-to-merge, merging, stuck, asked, reviewing, second-look, fixing, declined | merged on GitHub |  | merged |  |
| found, findings, ready, asked-to-merge, merging, stuck, asked, reviewing, second-look, fixing, declined | closed or taken back |  | closed |  |
| closed | seen open |  | found | count from zero |
| found, findings, ready, asked-to-merge, merging, stuck | seen open | the head moved | found | count from zero |
| declined | seen open | someone trusted moved the head | found | count from zero |
| reviewing, second-look, fixing | seen open | its author lost write access | found | count from zero |
| found | Reviewing is due | an outsider wrote it and its checks are fine | asked | ask a person |
| found | Reviewing is due | it is an update and its checks are fine | asked | ask a person |
| found | Reviewing is due | it passed once and an agent may look again | second-look | start a session |
| found | Reviewing is due | its checks allow a review and an agent may start | reviewing | start a session |
| found | Shipping is due | it is ours and broken | findings |  |
| asked | seen open | nobody has to be asked any more | found |  |
| asked | seen open | what was shown changed and a card may come | found |  |
| asked | a person says yes |  | found |  |
| asked | a person says no |  | declined |  |
| reviewing, second-look | the session ended | the head moved | found | count from zero |
| reviewing, second-look | the session ended | only its own setup fails | findings |  |
| reviewing, second-look | the session ended | a person stopped it | stuck | ask a person |
| reviewing, second-look | the session ended | the review found a weakness | stuck | post the review, ask a person |
| reviewing | the session ended | it passed once and is sensitive | found | post the review |
| reviewing, second-look | the session ended | the review tells of others work | stuck | post the review, ask a person |
| reviewing, second-look | the session ended | the review passed | ready | post the review |
| reviewing, second-look | the session ended | the review found something | findings | post the review |
| reviewing, second-look | the session ended | tries are left | found | count a try |
| reviewing, second-look | the session ended |  | stuck | count a try, ask a person |
| reviewing, second-look | GitHub isn't ready for it yet | tries are left | found | count a try |
| reviewing, second-look | GitHub isn't ready for it yet |  | stuck | count a try, ask a person |
| findings | seen open | nothing is left to repair | found |  |
| findings | Shipping is due | it is ours and had all its rounds | stuck | ask a person |
| findings | Shipping is due | it is ours and was sent back at the same commit | stuck | ask a person |
| findings | Shipping is due | it is an update and few are asked about | asked | ask a person |
| findings | Shipping is due | it is ours and an agent may start | fixing | start a session |
| fixing | the session ended | the head moved | found | count a round |
| fixing | the session ended | everything is repaired or answered | found | count a round |
| fixing | the session ended | a person stopped it | stuck | ask a person |
| fixing | the session ended | only its checks turned red meanwhile | stuck | ask a person |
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
| found, reviewing, second-look, findings, fixing, ready, merging | GitHub or git refused |  | stuck | ask a person |
| found, reviewing, second-look, findings, fixing, ready, merging | a text must not go onto GitHub |  | stuck | ask a person |

<!-- /flow -->

## Rules worth knowing
- **Whose pull requests are repaired and merged:** those on a branch `factory/…` opened by the account signed in to `gh`,
  and those with the label. Never one from a fork.
- **An outsider** is anybody whose account can't write to the repository, every bot, and a deleted account. A yes holds
  for the text and the commit that were shown; a change asks again. Comments of outsiders reach no agent. An open one on
  a line is named on the card before the merge, which then always asks. Nothing of an outsider's change is run in its
  review, and it is never merged by the factory.
- **Whose turn it is:** what a person wants first gets the free agents before the others. For what they put on hold no loop
  is ever due: nothing begins, nothing is asked and nothing is merged by itself. What runs or was asked already goes on.
- **A verdict** counts only from a run the plugin recorded as a review of exactly this head. The hidden mark in a posted
  review only keeps it from being posted twice.
- **A review** starts as soon as an agent is free, also while the checks of a commit still run, one at a time for a pull
  request. A red one is repaired first; an outsider's change and an update by Dependabot are reviewed only once they are
  green or there are none. A pass counts only with everything asked for done, and with a test that fails without the
  change or a reason why there is none.
- **A second look:** when a change that passed its review touches files that `.factory/look-twice` names, a further session
  looks for mistakes with security and money alone. Only its pass makes the change ready. Its findings go the way of all
  findings. It holds for exactly that commit, as the review does. A stranger's change gets none: it is never merged.
- **The same mistake again** (`lessons.ts`): a reviewer is shown what reviews of other pull requests here found in the last
  weeks, and names the one that is the same kind. Code checks that name; then the repair is asked for one line in
  `AGENTS.md`, once for each kind. Such a change always asks before the merge, and the card shows the line.
- **A merge** names the head that was reviewed, so GitHub refuses it when somebody has pushed since.
- **Checks are done** only once the commit's workflows are, since GitHub sums up only the checks there are: a workflow
  may still be queued, or one of its jobs not made yet. Until then “green” and “none” count as running; red stays red.
  Another app's suite may stay queued for good and holds up nothing. What can't be read, or is more than one page, never
  counts as done.
- **No checks** on a head is not green: it always asks.
- **One repair for a commit:** where a repair brought only answers and something is to be repaired again, a person is
  asked. So they are where a check that was not red at its start fails at its end. A session that left something of what
  it was given undone is a try without a result, and is followed by another.
- **Comments on lines** hold a merge up while they are open. One by somebody without write access doesn't, unless one of
  ours answers in it: no agent reads it, and the merge is asked for with the name of whoever wrote it.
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
- **Somebody who loses write access** while an agent works for them is an outsider from the next look on: the session is
  stopped, nothing it handed in is posted, and a person is asked before anything goes on. What it pushed before stays.
- **Dependabot** is no outsider. Its text is left out all the same, since other projects wrote it. In a public repository
  a person is asked before an agent runs the new packages, for a review or a repair. The yes holds for that commit and
  for what our own repair makes of it, as long as the text with the versions stays. A push by
  somebody else during that repair is let through with it: only who may write here can push there, or Dependabot itself.
- **A stranger who edits again and again** gets nobody a card each time: the open one says that the text has changed, and a
  yes there only brings the new text. By itself a card about the same piece of work comes once a day at most.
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
