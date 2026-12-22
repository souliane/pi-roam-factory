# Changelog

## [0.0.2]

### Added

- A repository's own git hooks: its `.factory/setup` can install them, and they run after the factory's.
- "Let an agent repair it" on the card about a setup that fails. The card says first what is wrong, and after another try
  whether it was the same.

### Fixed

- A setup that failed is tried again with the newest state of the default branch.
- Work in a folder that isn't committed is seen whatever a person's git is set to keep quiet about, and so it is kept.
- A session whose model fails a second time goes on again after the pause.
- A repository whose machine couldn't be reached is checked again after a minute.
- git finds `gh` by its path, whatever search path a session has.
- A branch in a fork is never taken for the one of a piece of work that has the same name.
- A repository is known to be private or public once it was checked: the settings show rightly whether a review's pictures
  go onto the pull request, and a ticket for all public repositories finds them.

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
