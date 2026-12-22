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

## What a change looks like

When a change touches what people see, its reviewer opens the pages, takes a picture of each before and after, on a
phone and on a desktop, and looks for new errors in the browser. The pictures stand on its line of the Board and on the
card that asks you for the merge. In a private repository they also stand in a comment beside the review on the pull
request; in a public one only once you switch that on for this repository in the settings, since a picture can't be
taken off GitHub again. Of a stranger's change there are none, since nothing of it is run.
