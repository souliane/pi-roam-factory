# Why it is made this way

An agent in one conversation can build a small change well. It gets harder with the tenth change: somebody has to start
each one, wait for the checks, read whether the tests prove anything, send it back, and remember what still lies open.
The agent itself is a poor judge of its own work, since it knows what it meant. The factory takes that part over.

## The choices

**Code decides, agents judge and edit.** What may start, what counts as reviewed and what is merged is decided by code
with tests, in [one table of steps](blueprint.md#the-steps). An agent builds, repairs and judges, and can't move
anything on by saying that it is done.

**Whoever built it doesn't judge it.** The review is a session of its own that saw nothing of the building. It has to
say for each thing asked for where it saw it, and to name a test that fails without the change.

**GitHub is the truth.** The factory keeps little, and reads GitHub before and after each of its steps. So a restart
does nothing twice, and you can always do something by hand in between.

**Three borders.** Each is there so that a mistake on one side stays there:

- between what an agent reports and what is accepted: a report is checked for gaps, then GitHub is read again;
- between the factory and your project: how your project is set up and tested stands in your repository, not in the
  factory;
- between the factory and what runs the agents: sessions, models, machines and sign-ins are Pi Roam's.

## What it costs

Every change is read by a second agent, often more than once, and that takes time and allowance. Tests have to run on
GitHub. A machine has to be there, best with a user of its own. For a small change that fits into one conversation,
which you read yourself anyway, this isn't worth it.

There is no limit on what the agents cost. What you label, which pull requests are open and how often your own loops run
decide that. Fewer agents at once make it slower, not cheaper. To stop, switch it **Off**.

## Where it comes from

Factory follows [teatree](https://github.com/souliane/teatree), a larger program by the same author with the same aim. It
carried its own database, its own worker and its own way to run agents. Much of that is what Pi Roam does today, so this
began anew as a plugin, in December 2026, with the lessons and without the code.
