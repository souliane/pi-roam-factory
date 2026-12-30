# The engine

This is the part of the factory that decides. It reads a repository on GitHub, works out what should happen next, and does
what no agent should do: it posts reviews and merges. It is also the only part that starts programs on the factory's
machine, so what reads or writes there and on GitHub for the settings, the skills and the chats lies here, too. What people
see and the sessions agents work in belong to the rest of the plugin.

- One call, `tick(run, input)`, for one repository and one loop. It keeps nothing: the plugin stores what comes back and
  gives it again at the next tick.
- Around it: `glance` (`glance.ts`) asks in one question what GitHub shows each loop of many repositories, so that a
  tick is made where that changed, and how many of their open issues are without the label. `goesOn` (`next.ts`) says which
  loops a tick leaves something to do for.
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
  found --> proposed: its pull is open
  found --> asked: nothing blocks it and an outsider wrote it and a card may come
  found --> building: nothing blocks it and an agent may start
  asked --> found: nobody has to be asked any more / what was shown changed and a card may come / a person says yes
  asked --> declined: a person says no
  building --> proposed: its pull is open / a pull request was handed in
  building --> merged: its pull was merged
  building --> stuck: a person stopped it / an issue needs nothing / a text must not go onto GitHub
  building --> built: its work is read here first
  building --> closed: a ticket needs nothing
  building --> aside: the session ended / GitHub or git refused
  proposed --> aside: GitHub or git refused / its pull is gone
  proposed --> stuck: a text must not go onto GitHub
  proposed --> merged: its pull was merged
  proposed --> declined: its pull was closed
  declined --> proposed: its pull is open
  aside --> proposed: its pull is open
  aside --> found: it is time to try again / a person says yes
  aside --> stuck: it was tried again often enough and a card may come
  stuck --> proposed: its pull is open
  stuck --> found: a person says yes
  stuck --> declined: a person says no
  aside --> declined: a person says no
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| found, asked, building, proposed, aside, stuck, declined | closed or taken back | its pull was merged | merged |  |
| found, asked, building, proposed, aside, stuck, declined | closed or taken back |  | closed |  |
| closed | seen open | it is an issue again | found | count from zero |
| merged | seen open | it was reopened after the merge | found | count from zero |
| building | seen open | its author lost write access | found | count from zero |
| found | Coding is due | its pull is open | proposed |  |
| found | Coding is due | nothing blocks it and an outsider wrote it and a card may come | asked | ask a person |
| found | Coding is due | nothing blocks it and an agent may start | building | start a session |
| asked | seen open | nobody has to be asked any more | found |  |
| asked | seen open | what was shown changed and a card may come | found |  |
| asked | a person says yes |  | found |  |
| asked | a person says no |  | declined |  |
| building | the session ended | its pull is open | proposed | count from zero |
| building | the session ended | its pull was merged | merged |  |
| building | the session ended | a person stopped it | stuck | ask a person |
| building | the session ended | its work is read here first | built | make the one commit |
| building | the session ended | a pull request was handed in | proposed | open the pull request, count from zero |
| building | the session ended | a ticket needs nothing | closed |  |
| building | the session ended | an issue needs nothing | stuck | ask a person |
| building | the session ended | tries are left | found | count a try |
| building | the session ended |  | aside | count a try |
| building, proposed | GitHub or git refused |  | aside |  |
| building, proposed | a text must not go onto GitHub |  | stuck | ask a person |
| proposed | seen open | its pull was merged | merged |  |
| proposed | seen open | its pull was closed | declined |  |
| proposed | seen open | its pull is gone | aside |  |
| declined | seen open | its pull is open | proposed | count from zero |
| aside | seen open | its pull is open | proposed | count from zero |
| aside | seen open | it is time to try again | found | count a second try |
| aside | seen open | it was tried again often enough and a card may come | stuck | ask a person |
| stuck | seen open | its pull is open | proposed | count from zero |
| stuck, aside | a person says yes |  | found | count from zero |
| stuck, aside | a person says no |  | declined |  |

### A pull request

```mermaid
stateDiagram-v2
  [*] --> found
  closed --> found: seen open
  found --> found: git hub brought it up / the head moved
  findings --> found: git hub brought it up / the head moved / nothing is left to repair
  ready --> found: git hub brought it up / the head moved
  asked_to_merge --> found: git hub brought it up / the head moved
  merging --> found: git hub brought it up / the head moved
  aside --> found: git hub brought it up / the head moved / others repaired what it lacked / it is time to try again / a person says yes / it is not ours and the owner was told
  stuck --> found: git hub brought it up / the head moved / others repaired what it lacked / a person says yes / it is not ours and the owner was told
  declined --> found: someone trusted moved the head
  reviewing --> found: its author lost write access / the head moved / it passed once and is looked at twice / tries are left
  second_look --> found: its author lost write access / the head moved / tries are left
  fixing --> found: its author lost write access / the wish was met / the head moved / everything is repaired or answered
  found --> stuck: it is ours and changes nothing / a text must not go onto GitHub
  findings --> stuck: it is ours and changes nothing / a text must not go onto GitHub
  ready --> stuck: it is ours and changes nothing / a text must not go onto GitHub
  found --> ready: it was read here
  found --> asked: an outsider wrote it and its checks are fine / it is an update and its checks are fine
  found --> second_look: it passed once and an agent may look again
  found --> reviewing: its checks allow a review and an agent may start
  found --> findings: it is ours and broken / it is ours to change
  asked --> found: nobody has to be asked any more / what was shown changed and a card may come / a person says yes
  asked --> declined: a person says no
  reviewing --> findings: only its own setup fails / the review found something
  second_look --> findings: only its own setup fails / the review found something
  reviewing --> stuck: a person stopped it / the review found a weakness / the review tells of others work / a text must not go onto GitHub
  second_look --> stuck: a person stopped it / the review found a weakness / the review tells of others work / a text must not go onto GitHub
  reviewing --> ready: the review passed
  second_look --> ready: the review passed
  reviewing --> aside: the session ended / GitHub isn't ready for it yet / GitHub or git refused
  second_look --> aside: the session ended / GitHub isn't ready for it yet / GitHub or git refused
  findings --> findings: it is ours and may lack only what is new on its target
  findings --> aside: it is ours and had all its rounds / it is ours and was sent back at the same commit / GitHub or git refused
  findings --> asked: it is an update and few are asked about
  findings --> fixing: it is ours and an agent may start
  fixing --> built: its repair is read here first
  fixing --> stuck: a person stopped it / a text must not go onto GitHub
  fixing --> aside: only its checks turned red meanwhile / the session ended / GitHub or git refused
  fixing --> findings: tries are left
  ready --> findings: it is ours and needs work / it is ours to change
  ready --> ready: it may lack a merge
  ready --> merging: it may be merged without asking
  ready --> asked_to_merge: it may be merged
  asked_to_merge --> ready: it may not be merged
  asked_to_merge --> merging: a person says yes / it may be merged without asking
  asked_to_merge --> declined: a person says no
  asked_to_merge --> findings: it is ours to change
  merging --> ready: seen open / tries are left
  merging --> aside: GitHub isn't ready for it yet / GitHub or git refused
  aside --> findings: it is ours and a person wrote on it / it is time to try again and it needs work / it is ours and needs work / a weakness is known
  stuck --> findings: it is ours and a person wrote on it / it is wanted all the same / it is ours and needs work / a weakness is known
  aside --> stuck: it was tried again often enough and a card may come
  stuck --> closed: it is ours and changes nothing
  stuck --> ready: it passed and the owner knows
  aside --> ready: it passed and the owner knows
  stuck --> declined: a person says no
  aside --> declined: a person says no
  found --> aside: GitHub or git refused
  ready --> aside: GitHub or git refused
  merging --> stuck: a text must not go onto GitHub
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| found, findings, ready, asked-to-merge, merging, aside, stuck, asked, reviewing, second-look, fixing, declined | merged on GitHub |  | merged |  |
| found, findings, ready, asked-to-merge, merging, aside, stuck, asked, reviewing, second-look, fixing, declined | closed or taken back |  | closed |  |
| closed | seen open |  | found | count from zero |
| found, findings, ready, asked-to-merge, merging, aside, stuck | seen open | git hub brought it up | found |  |
| found, findings, ready, asked-to-merge, merging, aside, stuck | seen open | the head moved | found | count from zero |
| declined | seen open | someone trusted moved the head | found | count from zero |
| reviewing, second-look, fixing | seen open | its author lost write access | found | count from zero |
| found, findings, ready | Reviewing is due | it is ours and changes nothing | stuck | ask a person |
| found, findings, ready | Shipping is due | it is ours and changes nothing | stuck | ask a person |
| found | Reviewing is due | it was read here | ready | say that it was read |
| found | Shipping is due | it was read here | ready | say that it was read |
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
| reviewing | the session ended | it passed once and is looked at twice | found | post the review |
| reviewing, second-look | the session ended | the review tells of others work | stuck | post the review, ask a person |
| reviewing, second-look | the session ended | the review passed | ready | post the review |
| reviewing, second-look | the session ended | the review found something | findings | post the review |
| reviewing, second-look | the session ended | tries are left | found | count a try |
| reviewing, second-look | the session ended |  | aside | count a try |
| reviewing, second-look | GitHub isn't ready for it yet | tries are left | found | count a try |
| reviewing, second-look | GitHub isn't ready for it yet |  | aside | count a try |
| findings | seen open | nothing is left to repair | found |  |
| findings | Shipping is due | it is ours and may lack only what is new on its target | findings | bring it up to date |
| findings | Shipping is due | it is ours and had all its rounds | aside |  |
| findings | Shipping is due | it is ours and was sent back at the same commit | aside |  |
| findings | Shipping is due | it is an update and few are asked about | asked | ask a person |
| findings | Shipping is due | it is ours and an agent may start | fixing | start a session |
| fixing | the session ended | its repair is read here first | built | make the one commit, count a round |
| fixing | the session ended | the wish was met | found | take the wish as done |
| fixing | the session ended | the head moved | found | count a round |
| fixing | the session ended | everything is repaired or answered | found | count a round |
| fixing | the session ended | a person stopped it | stuck | ask a person |
| fixing | the session ended | only its checks turned red meanwhile | aside |  |
| fixing | the session ended | tries are left | findings | count a try |
| fixing | the session ended |  | aside | count a try |
| ready | Shipping is due | it is ours and needs work | findings |  |
| ready | Shipping is due | it may lack a merge | ready | bring it up to date |
| ready | Shipping is due | it may be merged without asking | merging | merge exactly this commit |
| ready | Shipping is due | it may be merged | asked-to-merge | ask a person |
| asked-to-merge | seen open | it may not be merged | ready |  |
| asked-to-merge | a person says yes |  | merging | merge exactly this commit |
| asked-to-merge | a person says no |  | declined |  |
| asked-to-merge | Shipping is due | it may be merged without asking | merging | merge exactly this commit |
| asked-to-merge, found, ready | sent back with a wish | it is ours to change | findings | count from zero |
| merging | seen open |  | ready |  |
| merging | GitHub isn't ready for it yet | tries are left | ready | count a try |
| merging | GitHub isn't ready for it yet |  | aside | count a try |
| aside, stuck | seen open | it is ours and a person wrote on it | findings | take up a new word |
| aside, stuck | seen open | others repaired what it lacked | found | go on after others repaired it |
| aside | seen open | it is time to try again and it needs work | findings | count a second try |
| aside | seen open | it is time to try again | found | count a second try |
| aside | seen open | it was tried again often enough and a card may come | stuck | ask a person |
| stuck | a person says yes | it is ours and changes nothing | closed | close the pull request |
| stuck | sent back with a wish | it is wanted all the same | findings | count from zero |
| stuck, aside | a person says yes | it is ours and needs work | findings | count from zero |
| stuck, aside | a person says yes | it passed and the owner knows | ready |  |
| stuck, aside | a person says yes | a weakness is known | findings | count from zero |
| stuck, aside | a person says yes |  | found | count from zero |
| stuck, aside | a person says no |  | declined |  |
| stuck, aside | sent back with a wish | it is not ours and the owner was told | found | count from zero |
| found, reviewing, second-look, findings, fixing, ready, merging | GitHub or git refused |  | aside |  |
| found, reviewing, second-look, findings, fixing, ready, merging | a text must not go onto GitHub |  | stuck | ask a person |

### What isn't on GitHub yet

```mermaid
stateDiagram-v2
  [*] --> built
  built --> found: its author lost write access / somebody pushed meanwhile / nothing was committed and tries are left / an update is to be allowed
  reviewing --> found: its author lost write access / somebody pushed meanwhile / the review passed
  second_look --> found: its author lost write access / somebody pushed meanwhile / the review passed
  findings --> found: its author lost write access / somebody pushed meanwhile
  fixing --> found: its author lost write access / somebody pushed meanwhile
  ready --> found: its author lost write access / somebody pushed meanwhile
  proposed --> found: its author lost write access / somebody pushed meanwhile
  found --> found: its author lost write access / somebody pushed meanwhile
  aside --> found: its author lost write access / somebody pushed meanwhile
  stuck --> found: its author lost write access / somebody pushed meanwhile / a person lets it go
  built --> findings: its repair brought nothing and tries are left / it conflicts with what goes before it / a text must not go onto GitHub
  built --> aside: it brought nothing / GitHub or git refused
  built --> second_look: it passed once and an agent may look again
  built --> reviewing: its checks allow a review and an agent may start
  reviewing --> stuck: a person stopped it
  second_look --> stuck: a person stopped it
  reviewing --> built: it passed once and is looked at twice / tries are left
  reviewing --> proposed: it is new and passed and everybody can read it
  second_look --> proposed: it is new and passed and everybody can read it
  reviewing --> ready: it is new and the review passed
  second_look --> ready: it is new and the review passed
  ready --> proposed: it is exactly what was read
  ready --> findings: it conflicts with what goes before it / a text must not go onto GitHub
  reviewing --> findings: it conflicts with what goes before it / the review found something
  second_look --> findings: it conflicts with what goes before it / the review found something
  second_look --> built: tries are left
  reviewing --> aside: the session ended / GitHub or git refused
  second_look --> aside: the session ended / GitHub or git refused
  findings --> aside: it is ours and had all its rounds / it is ours and was sent back at the same commit / GitHub or git refused
  findings --> fixing: it is ours and an agent may start
  fixing --> stuck: a person stopped it
  fixing --> built: its repair is read here first
  fixing --> findings: tries are left
  fixing --> aside: the session ended / GitHub or git refused
  proposed --> findings: a text must not go onto GitHub
  found --> findings: a text must not go onto GitHub
  built --> stuck: it can never be sent
  ready --> stuck: it can never be sent
  proposed --> stuck: it can never be sent / only a person may send it
  found --> stuck: it can never be sent / only a person may send it
  ready --> built: it isn't what was read
  proposed --> built: it isn't what was read
  found --> built: it isn't what was read
  ready --> aside: GitHub or git refused
  proposed --> aside: GitHub or git refused
  found --> aside: GitHub or git refused
  aside --> built: its commit is still to be made and it is time / others repaired what it lacked / it is time to try again / its commit is still to be made / a person says yes
  aside --> findings: it is time to try again and it needs work / it is ours and needs work
  aside --> stuck: it was tried again often enough and a card may come
  stuck --> proposed: it is new
  stuck --> findings: sent back with a wish / it is ours and needs work
  stuck --> built: its commit is still to be made / a person says yes
  stuck --> declined: a person says no
  aside --> declined: a person says no
```

| From | When | Only if | To | And |
|:--|:--|:--|:--|:--|
| built, reviewing, second-look, findings, fixing, ready, proposed, found, aside, stuck | merged on GitHub |  | merged |  |
| built, reviewing, second-look, findings, fixing, ready, proposed, found, aside, stuck | closed or taken back |  | closed |  |
| built, reviewing, second-look, findings, fixing, ready, proposed, found, aside, stuck | seen open | its author lost write access | found | forget what isn't on GitHub, count from zero |
| built, reviewing, second-look, findings, fixing, ready, proposed, found, aside, stuck | somebody pushed meanwhile |  | found | forget what isn't on GitHub, count from zero |
| built | its commit is made | nothing was committed and tries are left | found | forget what isn't on GitHub, count a try |
| built | its commit is made | its repair brought nothing and tries are left | findings | count a try |
| built | its commit is made | it brought nothing | aside | count a try |
| built | Reviewing is due | an update is to be allowed | found | forget what isn't on GitHub, count from zero |
| built | Reviewing is due | it passed once and an agent may look again | second-look | start a session |
| built | Reviewing is due | its checks allow a review and an agent may start | reviewing | start a session |
| reviewing, second-look | the session ended | a person stopped it | stuck | ask a person |
| reviewing | the session ended | it passed once and is looked at twice | built | keep the review here |
| reviewing, second-look | the session ended | it is new and passed and everybody can read it | proposed | keep the review here, send exactly this commit, open the pull request |
| reviewing, second-look | the session ended | it is new and the review passed | ready | keep the review here |
| ready | Shipping is due | it is exactly what was read | proposed | send exactly this commit, open the pull request |
| built, ready, reviewing, second-look | it conflicts with what goes before it |  | findings |  |
| reviewing, second-look | the session ended | the review passed | found | keep the review here, send exactly this commit |
| reviewing, second-look | the session ended | the review found something | findings | keep the review here |
| reviewing, second-look | the session ended | tries are left | built | count a try |
| reviewing, second-look | the session ended |  | aside | count a try |
| findings | Shipping is due | it is ours and had all its rounds | aside |  |
| findings | Shipping is due | it is ours and was sent back at the same commit | aside |  |
| findings | Shipping is due | it is ours and an agent may start | fixing | start a session |
| fixing | the session ended | a person stopped it | stuck | ask a person |
| fixing | the session ended | its repair is read here first | built | make the one commit, count a round |
| fixing | the session ended | tries are left | findings | count a try |
| fixing | the session ended |  | aside | count a try |
| built, ready, proposed, found | a text must not go onto GitHub |  | findings |  |
| built, ready, proposed, found | it can never be sent |  | stuck | ask a person |
| ready, proposed, found | it isn't what was read |  | built |  |
| proposed, found | only a person may send it |  | stuck | ask a person |
| built, reviewing, second-look, findings, fixing, ready, proposed, found | GitHub or git refused |  | aside |  |
| aside | seen open | its commit is still to be made and it is time | built | make the one commit, count a second try |
| aside | seen open | others repaired what it lacked | built | go on after others repaired it |
| aside | seen open | it is time to try again and it needs work | findings | count a second try |
| aside | seen open | it is time to try again | built | count a second try |
| aside | seen open | it was tried again often enough and a card may come | stuck | ask a person |
| stuck | a person lets it go | it is new | proposed | let this commit go, send exactly this commit, open the pull request |
| stuck | a person lets it go |  | found | let this commit go, send exactly this commit |
| stuck | sent back with a wish |  | findings | count from zero |
| stuck, aside | a person says yes | its commit is still to be made | built | make the one commit, count from zero |
| stuck, aside | a person says yes | it is ours and needs work | findings | count from zero |
| stuck, aside | a person says yes |  | built | count from zero |
| stuck, aside | a person says no |  | declined |  |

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
- **Long queues:** each loop has at most ten sessions for a repository, at work or waiting; one whose agent waits for a
  person's answer is not counted. How many of them work at once is for the plugin to say, by the machine. A session's
  folder is made only while the plugin says that the disk has room for it.
- **The line of finished work** (`line.ts`): in a private repository one pull request of the factory's is on its way at a
  time. One that a person has to let in holds it, however long that takes; one that waits for them for anything else holds
  nobody up. So does the only one in repair, unless the default branch is red. Where another of the factory's was merged
  while one was open, GitHub brings that one up to date once before its merge. With as much finished work waiting as goes
  into one pull request, no issue or ticket is begun; in a public repository the open cards to merge count, too.
- **A finished piece that clashes** before it is on GitHub isn't merged by its repair: it is begun anew on what it has to
  fit onto, with its one commit. So nothing stays on its branch of other work it was repaired onto before, which may never
  go in. Where a branch still holds such work, or nothing of its own, no commit is made of it and it goes back as a clash
  does. Lines of the other work at the very place that clashed are the review's to find.
- **A review** starts as soon as an agent is free, also while the checks of a commit still run, one at a time for a pull
  request. A red one is repaired first; an outsider's change and an update by Dependabot are reviewed only once they are
  green or there are none. Where GitHub merged the target into a red one, its review waits until the checks of the newest
  such commit are done, an hour at most from that commit. A pass counts only with everything asked for done, and with a test that fails without the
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
  list and for passages of a ticket (`privacy.ts`). A weakness that a review finds goes to the owner's card only. In a
  public repository the engine alone sends a commit, from a repository of its own (`outbox.ts`), after the same look at
  all it brings. Private names are looked for where Pi runs, and their list never gets to the agents' machine. Where
  agents push themselves, a git hook looks for secrets and passages (`push-guard.ts`). It is a net against mistakes, not
  a lock: whoever wants to get round it, with `--no-verify` or `gh api`, can.
- **Weaker checks** are found by code (`weakened.ts`): tests that go, checks that are silenced, settings, workflows and
  rules that change. Each needs a reason in the review, and the merge is always asked for.
- **What others brought** is no change of a piece (`changed-here.ts`): in a pull request to the default branch, a file
  that the newest commit there has with the same mode, kind and hash, or that neither has, isn't looked through. Not in a
  stranger's change, nor on top of work that isn't merged yet.
- **New packages** are found by the same code: new names in the lock files of npm, uv and Poetry, any change of another
  lock file, new lines of `requirements` files, and the settings files of package tools. `package.json` and the like
  aren't read: what they bring shows in the lock file, or isn't seen. No second agent settles these, so a person is asked,
  with as much of the review's reason as fits on the card. Not for an update by Dependabot: a person said yes to that
  already.
- **A red default branch** is repaired without a question, before all other work, and nothing is merged into it until it
  is green.
- **Somebody who loses write access** while an agent works for them is an outsider from the next look on: the session is
  stopped, nothing it handed in is posted, and a person is asked before anything goes on. What it pushed before stays.
- **Dependabot** is no outsider. Its text is left out all the same, since other projects wrote it. A person is asked
  before an agent runs the new packages, for a review or a repair. The yes holds for that commit and for what our own
  repair makes of it, as long as the text with the versions stays. A push by somebody else during that repair is let
  through with it: only who may write here can push there, or Dependabot itself.
- **A stranger who edits again and again** gets nobody a card each time: the open one says that the text has changed, and a
  yes there only brings the new text. By itself a card about the same piece of work comes once a day at most.
- **Names of its own:** each session's folder has a name, 20 ports and a database (`own-names.ts`). What still runs under
  them ends when the folder goes.
- **Tries and rounds:** after two sessions without a result (a setting), or five repairs in a row that no review let
  pass, the work steps aside. It is tried again twice by itself, then at once by a fresh agent that is told why
  the others failed and goes another way, and then a person is asked. After six repairs in all a
  card comes at once, and so it does when the repair of a red default branch steps aside, or when the repairs in a row
  left a person's comment on a line without an answer. A repair for nothing but a conflict, or for being behind, isn't
  one of the six and runs after them, too: such repairs have a limit of their own, ten.

## Add a rule

1. Write the test first, in `test/engine/code-loop.test.ts`, `review-loop.test.ts` or `ship-loop.test.ts`. `Shop` there plays
   GitHub and the rest of the plugin.
2. Add the question to `case.ts`. Its name is the text in the table, so make it a sentence.
3. Add the row to `flow.ts`, above the rows it should win against.
4. Run `npm run flow`. It writes the table into this file and its short form into `docs/blueprint.md`; a test compares
   them.
