# Loops

What an agent shall do again and again, such as a morning press review. You say what and when; at each time a new
session does it, knows its last results, and hands in what it found.

## What it does

- **A list of loops** belongs to a place in Pi: Pi itself, a project, a factory. The first loop you add there makes
  it.
- **When**: every so many minutes, or on chosen days at a time, in your time zone.
- **The result** is a document beside the list, and a card in your Inbox, whose title asks what you have to decide,
  if anything. With nothing new there is neither, only a word on the loop's line. The loop says with it whether it asks
  you something: only then does your [phone](../phone/README.md) ring for it. News, a failed run and a deleted loop wait
  in your Inbox.
- **An answer on that card.** Tap one of up to three suggestions, such as "Fix the first one", or write what you want.
  It goes to the session of that run, or to a new one that is given the result if that is gone. What the agent answers
  comes back as a card of the same kind, with the link if an issue or a pull request came of it. "Talk about it" opens
  the session itself. If the loop was deleted meanwhile, a card says so and gives you your words back.
- **What it is sure of becomes an issue by itself,** in a private repository with a label that hands issues to a
  factory: what it saw happen or read in the code, with a clear repair, and an update that closes a security hole which
  the check of the lock file names, without a new package. At most three in a run, and the first line says that a loop
  opened it and no person has read it; while ten such issues are open, a loop opens no further one. The rest asks you on
  the card, and so does what the docs promise and the code doesn't do: which of the two is right is yours to say.
  `Issues: never` in its instruction turns that off.
- **Ready-made loops** to start from: a press review, and for a repository an architecture review, a bug hunt, tidying
  issues, docs still right, package updates and forgotten branches. Each is off until you switch it on, and its text is
  yours to change. As they come, those for a repository are told to change, close, delete and merge nothing, but for the
  one that tidies issues.
- **They keep up by themselves.** After an update, a ready-made loop whose text nobody changed takes the newer one.
  Paragraphs you added stay where they stood, and its time, model, folder, name and switch stay as they are. A changed
  word within a paragraph keeps a text as it is, while an added paragraph doesn't. The loop then says that there is a
  newer text, and **Put the newer text here**, under **Change**, puts it into the field, in place of all of yours; yours
  runs until you press **Save**. Nothing is said where the only paragraph you changed is the one that is newer.
- **A text that does more by itself waits for your press,** also where nobody changed yours. So a "Tidy issues" from when
  it only proposed stays as it is until you take the newer text: that one closes and changes issues by itself in private
  repositories.
- **Tidying issues,** once a day. In a private repository it closes what is done, naming the change and after the check
  that the issue describes, and what is double, after it added to the older one's text what only the newer one says. At
  most ten issues stay open that nobody has in hand: each other one gets its line on a pinned issue “Later” and is closed
  as not planned. A new idea is a comment there, which the next run puts on the list. In a public repository it only
  proposes.

## What it can reach

A loop works by itself, and what it reads was written by strangers. Somebody may have hidden an order in it, and
agents obey such orders now and then. So know what a loop can do:

- **On its machine: everything its user can.** It has a shell. Files, sign-ins, the network: what that user reaches,
  the loop reaches. Give loops a machine, or a user, of their own. If a loop works as the user that runs Pi, its line
  and its form say so.
- **Of the processors: a part.** Each command of its shell runs at the lowest priority, on half of the processors that
  are free and two at least. That is no lock: it can give itself all of them again.
- **On GitHub: its own tool reads issues and pull requests** and leaves out what people wrote who may not write to the
  repository. Its shell refuses the usual ways round that. That is no lock: with a script or a command put together
  from pieces it can still get at such a text, and release notes, merged changes and web pages may carry one, too.
- **In Pi: little.** It gets none of your private instructions and connected systems, can't reach other agents,
  installs nothing, and calls only a short list of tools. What earlier runs handed in is given to it as data.

An answer on a card lets a loop do no more than that. But what you send there goes before the loop's instruction, also
where that says to change nothing. The suggestions were written by an agent that read strangers' texts, so read one
before you tap it: the button shows the whole of it, and exactly that is sent.

What a loop may open an issue for is a rule in words, no lock: an agent may get it wrong, or be talked into it by what
it reads. The issue counts as yours, so no card asks about it. Where your factory merges by itself, such a finding can
reach the default branch without a person. With "Ask me" you see it before the merge.

That the loop which tidies issues closes and changes only what it should is such a rule, too. It is told to change no
file, branch or pull request, and to leave alone what is in hand, what somebody opened again, what speaks of wrong money,
lost data, security or a deadline, and a fault that looks repaired but whose check it couldn't run, which it asks you
about. What it does to an issue can be taken back: a closed issue is opened again with one press, and its text stands as
it was; what an older one said before something was added to it is in its edit history.

## What is kept

For files a run needs only while it works, such as pages it downloads, its session gets a folder of its own, and is told to
use no other. It goes when the run ends.

The last three results show on the line, the documents of the last ten runs stay, and ten of longer answers. Sessions of
older runs leave the lists, and are deleted after three days. When you delete the whole list, the sessions go at once
and the documents stay.

What you made yours is never touched: a session you wrote in, also by an answer on a card, moved or archived yourself,
and a document you changed, renamed or moved.

## For other plugins

`contract.web.ts` has `LoopsAt`, which draws a place's loops on any page, and `useLoopsAt`, which reads and changes
them. On the server, `LoopsAnywhere` (`contract.server.ts`) lists a place's loops, switches them off (all, or all but
some), and adds or removes one. `contract.text.ts` says in words when a loop runs.

A plugin that added a loop can give each of its runs a text that the session reads as data: it contributes a `read` to
the registry `LoopFeeds` (`contract.server.ts`). Where `read` says that there is nothing, there is no run: no session,
the last results stay, and only its time is noted.
