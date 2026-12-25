# Reporting a weakness

Please don't open an issue for it, and don't show it in a pull request.

[Report it privately on GitHub](https://github.com/souliane/pi-roam-factory/security/advisories/new) instead: the repository's
**Security** tab, then **Report a vulnerability**. Only the maintainer sees it.

What helps:

- the commit: `pi-roam plugin sources` says which one runs;
- what somebody could do with it, and what they need for it (an issue in a public repository, say);
- the steps, on a repository made for the purpose. Leave out real tokens and other people's data.

One person maintains this in their free time, so an answer can take some days. You'll be told whether it is confirmed
and when it is fixed, and named in the notes if you like.

## Before you use it on a public repository

The agents work as a user of the machine and can do what it can. Give the factory a user or a machine of its own,
without `sudo`: [how, in four steps](docs/safety.md#give-it-a-user-of-its-own). On GitHub they can reach every
repository that the sign-in of that user can.

## What counts

What the factory promises stands in [How it stays safe](docs/safety.md). A way around one of
those promises is a weakness: a merge that shouldn't have happened, an agent started by a stranger's text without a
person's yes, a verdict from a session that wasn't the reviewer, a stranger's change that was run or merged, a secret or a
private word that the factory posted or let through in a push.

Known, and written down there: an agent can reach whatever its user can reach, on the machine and on GitHub, and it can
open pages the factory didn't hand it. The marks around text from GitHub and the rules in the instructions make a
planted order less likely to work; they don't rule it out. An order that got through them is still worth a report.
Weaknesses in [Pi Roam](https://github.com/earendil-works/pi) or the GitHub CLI belong to those projects.

Only the newest state of `main` gets fixes.
