# Changelog

## [0.0.1]

The first version, an alpha.

### Added

- A factory in a place of its own, for one or more GitHub repositories; its sessions live there too.
- Tickets: written once, worked on in each of the repositories you choose, with a pull request in each.
- Three loops: Coding builds tickets and the issues labelled `factory`, Reviewing reads open pull requests, Shipping
  repairs the factory's own and merges them.
- Two things a review has to report before it can pass: each thing asked for was seen done, and the change's tests fail
  without it.
- The loops: a switch for each, and per repository the last and next run, what it did and what went wrong; Run now.
- The Board: Waiting for you, Working, Waiting for GitHub, Done, with links to GitHub and to the session, and a ticket's
  repositories in one group.
- Pictures of the pages a change touches, before and after: on the merge card and the Board, and in a comment beside the
  review on GitHub. A switch per repository; in a public one it starts off, since GitHub takes no picture back.
- Presets: Working, Reviews only, Off.
- A score card, reached from the settings: this month beside the one before, and what happened on the way of each
  merged piece of work.
- Two commands in the command menu, from any page: write a ticket, and pause all of it.
- Inbox cards: before a merge, before an agent reads a stranger's text (a stranger's pull request is never merged), when
  there are no checks, and when something is stuck.
- Settings: repositories, machine and folder, model, agents at once, how often, merge rule, each loop's instruction.
- What differs from what is shipped, in the settings: each thing with the shipped value, a text with its changed lines,
  and a way back.
- A factory as files: save it as an archive with `factory.json` and a file for each text of yours, and read one in, seeing
  first what would change. Machine, folders and sign-ins stay out; repositories and private words go in when you say so.
- The label is made in each repository you add.
- A warning for each default branch that isn't protected on GitHub, where that is possible, and where a rule demands
  somebody else's approval.
