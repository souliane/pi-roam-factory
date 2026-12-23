# What you can give it

## An issue

Give an open issue the label `factory`. When somebody wrote it who can't write to the repository, a card shows you the
text first, and no agent reads it before your yes.

A pull request from a branch of the repository gets repaired and merged like the factory's own when you give it the same
label. Updates by Dependabot are reviewed and merged without one. Every other pull request is only reviewed.

## A ticket for many repositories

You want a newer Python in all your public repositories. You write it down once:

> **Move to Python 3.14.** Raise it wherever the repository names a version, and repair what breaks.

and choose "all public ones". Each repository gets an agent, a branch and a pull request of its own, and the Board shows
them together. A repository without Python says "nothing to do here". Trouble in one doesn't hold up the others.

Your ticket's text isn't posted; each pull request says in its own words what was done and why. The repositories are
worked on side by side, so a change that has to wait for another repository isn't for a ticket.

A good wish says what should be different, and how one sees that it is done. An example helps more than a long
explanation.

## A look before it is built

Switch on **Look before building** in the settings, under "Steps", "Checking". Then an agent first looks whether an
issue or a ticket still makes sense: is it there already, does something else come first, is there a clearly better way,
can it mean two things? It is told to change nothing, and a push from its folder is refused. When nothing speaks against
it, the building starts at once and gets what was found. Otherwise a card tells you the reason, and you choose: as
proposed, as written, leave it, or built the way you say there. That wins over the text of the issue, for the agent that
builds it and for the one that reviews it. A new ticket can say that it is to be built as it is. No real agent has done
this look yet, so watch the first ones.

## What a change looks like

When a change touches what people see, its reviewer opens the pages, takes a picture of each before and after, on a
phone and on a desktop, and looks for new errors in the browser. The pictures stand on its line of the Board and on the
card that asks you for the merge. In a private repository they also stand in a comment beside the review on the pull
request; in a public one only once you switch that on for this repository in the settings, since a picture can't be
taken off GitHub again. Of a stranger's change there are none, since nothing of it is run.

## Chats beside it

A chat in the factory's project doesn't change code itself. It reads the project's files but has no tool to write one or
to run a command, so what you ask of it becomes a ticket, and goes through building, review and your yes like all other
work. It reads an issue or a pull request with its reviews and checks; of what people without write access wrote it gets
only the link and how many texts were left out. It tells you why something stands still, and can have it tried again or
stop an agent. If you want the chats there to change code themselves, switch **Chats here hand their work to Factory**
off in the settings. That holds for all chats of the project, not for a single one. A loop of your own that runs in the
project keeps its tools, whatever the switch says. When the factory lives in Pi itself and not in a project, chats stay
as they are.

## A loop of your own

That is a [plugin of its own](../plugins/loops/README.md), which comes with Factory and works without it too. A loop has
a name, an instruction and a time: every so many minutes, or on chosen weekdays at an hour. Each time a fresh session
does it and gets the last three results, so that it needn't repeat itself. The result is a document in Pi Roam, with a
notice in your Inbox when there is something new.

If the switch of a loop says "Choose a model first", nobody has chosen one for new sessions in your Pi yet, even if its
first page shows one. Choose it there, under **Session defaults**, or for this loop alone: press **Change** on it and
pick one under **Model**.

Ready-made ones come along, off until you switch them on: the [press
review](../plugins/loops/templates/press-review.md), with the subjects and sources as two short lists for you to change,
and six for a repository, such as a bug hunt or a look at whether its docs are still right. Those six are told to only
propose, and to close, delete and merge nothing. With a real model, the press review and two of the six have run so far:
"Docs still right" and "Tidy issues".
