# Factory

`souliane.factory`, a plugin for Pi Roam: loops that code, review and ship on GitHub repositories. What it does for
you is in the [repository's README](../../README.md); this page says how it is built.

## Two parts

**The engine decides.** `engine/` reads GitHub, moves each piece of work through a table of allowed steps, posts reviews
and merges. It looks at one repository at a time, knows nothing of the others, and stores nothing. What decides is pure:
no network, no clock, no disk. What starts `gh` and `git` gets one function for it from outside, which starts them on
the factory's machine through Pi Roam.

**The rest shows and keeps.** It stores what the engine returned, wakes it when a loop is due, starts and follows the
sessions, raises the cards and draws the page. It holds the list of repositories, and turns a ticket into one piece of
work for each repository chosen. No rule about GitHub, reviews or merging is written there.

```text
a loop is due, for each repository
  → tick, with the stored items, the answers from cards and the ended sessions
  → the engine reads GitHub, decides, and returns the new list of items and what to do
  → the list is stored, then it is done: a session started, a card raised or taken back
```

Loops of your own are the plugin [Loops](../loops/README.md): the factory shows those of its place, and its Off switches
them off too. One of them it adds by itself, [Look back](../../docs/what-it-does.md#looking-back): each of its runs is
given a list counted from the steps of the work ([`look-back.ts`](look-back.ts)). Another factory's Look back in the same
place is none of it: not counted, switched off or saved ([`look-back-id.ts`](look-back-id.ts)).

If the engine fails for a repository, nothing is stored for it, the loop shows the sentence it gave beside that
repository, and it tries again: after one minute, then two, then four, and never later than after five. What only a
person can put right waits five minutes at once. The others go on.

## When it looks

A look costs GitHub's allowance, which your agents use too, so it is made when there is something to see. Nobody sets
how often.

- **What Factory knows by itself:** an agent handed in, a card was answered, more agents may work. The loop looks at
  once, and after a look in which work moved, so does each loop that can take it on
  ([`engine/next.ts`](engine/next.ts)).
- **What only GitHub knows:** every 15 seconds one question glances at all repositories of a factory
  ([`engine/glance.ts`](engine/glance.ts), [`watch.ts`](watch.ts)). A loop looks where GitHub shows something else than
  just before its last look.
- **What no glance shows:** each loop looks every 15 minutes anyway, or once an hour in a repository in which nothing is
  open, if the glance shows it. Checks can count as running although GitHub's sum of them says otherwise, as while a
  workflow is still at work, and their end may not change it. A loop that waits for such checks looks again within a
  minute.
- **The allowance:** what the glances and the time ask for is rationed, so that ten busy repositories stay below half of
  what a sign-in has in an hour. While GitHub says that little is left, or refuses a glance, a look or a check for
  having been asked too much, at most one look in three minutes starts for what the glances or the time ask, and no
  check that failed or warned is repeated. A glance that heard it comes again after five minutes only.

[`test/pace.test.ts`](test/pace.test.ts) plays a day and an hour, and counts both.

## One piece of work

Every piece of work has a key: `acme/shop#12` for an issue or a pull request, `acme/shop#ticket:…` for a ticket,
`acme/shop#red-…` for the repair of a failing default branch. A key has one session at a time, and what the engine posts
on GitHub carries a hidden mark by which it is found again: so the same input twice does nothing twice. A session works
in a git worktree the engine made for it, and its end wakes the engine, which looks on GitHub what came of it.

The steps are in [`engine/flow.ts`](engine/flow.ts), in one table. A step that isn't there can't happen.

## What an agent gets

- The instruction of its loop: [`instructions/`](instructions/), or your own text from the settings.
- For a ticket its text, as the task itself: somebody with a role here wrote it.
- Your sets of skills, as links in the folder it starts in: Pi finds them there and offers each skill
  ([`engine/skill-set.ts`](engine/skill-set.ts)).
- The facts the engine names, such as the number and the commit. Code marks them as data, so that a changed
  instruction can't take the mark away.
- Only in a review session: the tool `souliane__factory__review__report`. No other session can give a verdict. It
  refuses a pass whose report says that something asked for isn't done or that a test didn't fail without the change, or
  leaves either out. It checks what is reported, not whether it is true.
- Only in the session of a second look: a tool to say whether there is a mistake with security or money, or less is
  checked than before.
- Only in the review of a stranger's pull request: a tool to look at the change and one to report, and nothing else.
- Only in a coding session: a tool to hand in the title and text of the pull request, and one to say that the repository
  needs no change, and why. Only in a repairing session: a tool to hand in its answers to findings, and
  the new text of the pull request when the old one no longer holds.

## Words

The texts of the pages are in one catalogue, `messages.ts`, so that they can be translated. What the engine and the
store say, on a line of the Board, on a card or as an error, is plain English and stands where it arises: most of it in
`engine/words.ts` and `engine/cards.ts`.

## Develop

[`CONTRIBUTING.md`](../../CONTRIBUTING.md) has the set-up and the commands. The tests run a real Pi Roam server with a
scripted model, a stand-in for `gh`, and git in temporary folders.
