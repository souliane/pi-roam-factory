# What you can give it

## An issue

Give an open issue the label `factory`. When somebody wrote it who can't write to the repository, a card shows you the
text first, and no agent reads it before your yes. Say in it how large the change may get, if you care: what is left out
for that stands under "Left out" in the pull request, and doesn't come back by itself once the merge has closed the
issue.

Where one issue needs another one first, mark it on GitHub as “Blocked by” that one, then give it the label right away:
Factory begins it once all that block it are closed, and the other way round its work may have begun already.

A pull request from a branch of the repository gets repaired and merged like the factory's own when you give it the same
label. Updates by Dependabot are reviewed and merged without one. A card asks you before an agent tries one, since that
runs the new packages. Every other pull request is only reviewed.

A change that may bring a new package [asks you before the merge](settings.md#what-always-asks), also with "By itself".

The pull request comes later than you may expect: the work is reviewed on your machine first, and repaired there. Until
then the Board says "Built, not on GitHub". In a private repository one of the factory's pull requests is on its way at
a time: the others wait, and up to five go out together in the next one, a commit each. If you are asked before a merge,
one yes is for all in it. One you gave "Do this first" goes out at once. In a public one [nothing private is to get
out](safety.md#what-gets-into-a-public-repository), but the text of your issue is public from the start, so write
nothing private into it.

One that is being repaired holds nobody up: what is finished goes out beside it. Once that repair is back to its review,
both count, and nothing more goes out before one of them is merged. Two in repair at once hold the others back, and so
does a red default branch. Work that was repaired to fit onto one of them waits until that one is merged or closed.

Where another one of the factory's pull requests was merged while one was open, that one's checks may have run without
it. So before it is merged, GitHub merges what is new on the default branch into it, once, and it is checked and reviewed
anew. A card "Merge?" comes after that; one that was up already stays, and its yes counts.

What you have to let in holds the others back, however long it takes: a draft, one that needs somebody's approval, and,
if you are asked before each merge, one whose card asks "Merge?". A draft and one that needs an approval do so also
while they are repaired. One that waits for something else holds nobody up: a
comment that you have to resolve, say, or your answer to its agent's question. Neither does one on hold. So a draft that
you forgot holds back all that is finished in its repository, and only the Board says so: put it on hold, and the others
go on.

While five finished pieces wait, nothing new is begun in that repository, and the line of an issue on the Board says so.
In a private repository what waits to go out counts; in a public one, where each piece goes out by itself, each open
card that asks "Merge?" counts, too. What is on hold doesn't. What is at work goes on. "Do this first" begins all the
same, and so does the repair of a red default branch.

## A ticket for many repositories

You want a newer Python in all your public repositories. You say it once, to a chat in the factory's project:

> Write a ticket for all public repositories: move to Python 3.14. Raise it wherever the repository names a version, and
> repair what breaks.

Its agent writes the ticket. Name the repositories instead, or say "all", if you want others. Each repository gets an
agent, a branch and a pull request of its own, and the Board shows them together. A repository without Python says
"nothing to do here". Trouble in one doesn't hold up the others.

Your ticket's text isn't posted; each pull request says in its own words what was done and why. The repositories are
worked on side by side, so a change that has to wait for another repository isn't for a ticket.

A good wish says what should be different, and how one sees that it is done. An example helps more than a long
explanation.

## When a card comes

On the Board you can answer as soon as something waits for you: **Answer** on its line brings the question up. The card
in your Inbox, and with it a message to your phone, comes up to twenty minutes later, and only if its reason still holds
then: many go away by themselves before, with a new commit or with what is new on the default branch.

Each card in which the factory asks you something says in its first paragraph what happens if you do nothing.

The card comes at once about a stranger's text, a red default branch and its repair, a weakness that is told to you
alone, and a missing sign-in to GitHub. What an agent itself wants to know comes at once, too, unless
[another agent answers it](what-it-does.md#its-agents-questions): how to build something, and what is written down.

A factory with no loop on puts no new card in your Inbox. What waits is asked once a loop is on again, and **Answer** on
the Board works meanwhile.

While nobody is signed in to GitHub on the factory's machine, one card says so, with the factory and the machine by
name. You needn't do anything with it: it goes by itself once somebody has signed in there. "I know" puts it away, and
it doesn't come again until GitHub has answered in between or the factory was off.

## Your own words on a card

Every card with a choice has a field below its buttons. What you send there alone is a yes, with what you want said in
it: an agent begins, or tries again, and goes by it above the text of the issue. On the card that asks to merge it is
what to change first; the pull request is repaired and reviewed, and the card comes back. The same holds for the card
that asks whether a change of `.github/` may be sent to a public repository. Words never merge, and they never send.
While the factory is at that pull request again, the card stays, so that you can finish what you are writing; its
buttons count for nothing then. It goes once the pull request is no longer the factory's.

About work by somebody without write access only a button decides, also when it is stuck: words alone start no agent on
their text. About somebody else's pull request, by somebody with write access, of which only you were told something,
words alone have it reviewed again.

A button decides, and what stands in the field goes along to the agent that goes on by it. Where none would read it, the
button can't be pressed while there are words in the field, and the card says why: "Merge" and "Send it", and "Try
again" and "Start without it" on the card about a setup that fails. With "No", "Leave it" and "Close it" your words are
kept in the history of the work, and no agent reads them.

The agents get your words whole. A passage of them isn't posted on GitHub, also not in a private repository: a pull
request says in its own words what was changed.

## Whose turn it is

On each line of the Board, and for a whole ticket, you can say two things under "More". **Do this first** gives it the
next free agent, before everything else that waits, also in your other repositories, and has work that was set aside
tried again at once. Work whose card asks you already waits for your answer there. Only the repair of a red default
branch comes before it in the same repository, since nothing can be merged there without that. **On hold** lets nothing
new begin for it: no agent, no new question, no merge by itself. An agent that is at work finishes, and a question that
is open already still counts when you answer it. **Go on**, on the line itself, ends the hold. What is first stands on
top of its column. An issue and its pull request always have the same.

## What a change looks like

When a change touches what people see, its reviewer opens the pages, takes a picture of each before and after, on a
phone and on a desktop, and looks for new errors in the browser. The pictures stand on its line of the Board and on the
card that asks you for the merge. In a private repository they also stand in a comment beside the review on the pull
request, unless you switch that off in the settings; in a public one never, since a picture can't be taken off GitHub
again. Of a stranger's change there are none, since nothing of it is run.

In the same pages Factory looks by itself, before and after, for what a machine can see: text or buttons that are cut off,
text too pale to read, and what the keyboard or a screen reader can't reach. Only what is new with the change counts. The
review says it under "Worth a look", and it holds no merge up. The part for contrast and the keyboard is
[axe-core](https://github.com/dequelabs/axe-core).

## Chats beside it

A chat in the factory's project doesn't change code itself. It reads the project's files, with helpers (subagents) of
its own if it likes, but neither it nor they have a tool to write one or to run a command, so what you ask of it becomes
a ticket, and goes through building, review and your yes like all other work. It reads an issue or a pull request with
its reviews and checks; of what people without write access wrote it gets only the link and how many texts were left
out. It tells you why something stands still, and can have it tried again or stop an agent. If you want the chats there
to change code themselves, switch **Chats here hand their work to Factory** off in the settings. That holds for all
chats of the project, not for a single one. A loop of your own that runs in the project keeps its tools, whatever the
switch says. When the factory lives in Pi itself and not in a project, chats stay as they are.

Any chat of yours, in whatever project, can also ask something of the factory itself. For what gives its agents more, a
card in your Inbox says what would change, in the program's own words, and only your **Yes** there makes it: that it
merges by itself, one more repository for its list, another machine or folder, a loop that runs again. A yes holds for
what the card showed, and for a day; if something changed meanwhile, nothing is done and a second card says why. After a
**No** the same isn't asked again for a day. What gives no more is done at once, without a card: a loop off, and asking you
before each merge again. The chat that switched a loop off can have it on again for a day, unless somebody switched it
since; if it is still off after that day, a card asks you. The factory isn't moved while an agent works there, or while
finished work lies there alone; what only waits for a free agent begins in the new place. The old folder stays as it is.

An idea that nobody ordered becomes no ticket and no issue: the chat gives you its line for the pinned issue “Later”,
which you put there as a comment if you want to keep it.

## A loop of your own

That is a [plugin of its own](../plugins/loops/README.md), which comes with Factory and works without it too. A loop has
a name, an instruction and a time: every so many minutes, or on chosen weekdays at an hour. Each time a fresh session
does it and gets the last three results, so that it needn't repeat itself. The result is a document in Pi Roam, with a
notice in your Inbox when there is something new.

A loop thinks with the default you chose for new sessions in your Pi, else with the first model your Pi offers. To give
it one of its own, press **Change** on it and pick one under **Model**. Without any model in your Pi it can't be
switched on.

Ready-made ones come along, off until you switch them on: the [press
review](../plugins/loops/templates/press-review.md), with the subjects and sources as two short lists for you to change,
and six for a repository, such as a bug hunt or a look at whether its docs are still right. Five of those are told to
change, close, delete and merge nothing; the one that tidies issues closes and changes them itself where the repository
is private. In a private repository a loop also gives the factory [what it is sure
of](../plugins/loops/README.md#what-it-does) as an issue by itself. Each of the seven has run with a real model, the one
that tidies only with its earlier text, which proposed and changed nothing. A later version may bring a better text: a
loop whose text you didn't change [takes it by itself](../plugins/loops/README.md#what-it-does), unless the newer one
does more by itself.

A factory adds one by itself, [Look back](what-it-does.md#looking-back), which is on: once a day it looks for why
something keeps going wrong in the factory's own work. Switch it off if you don't want it. The preset Off switches it
off, too, and then it stays off until you switch it on again. Where two factories share a place, each one's Off leaves
the other's Look back as it is.
