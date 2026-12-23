# Changelog

## [0.0.2]

### Added

- Look before building: an agent looks first whether an issue or a ticket still makes sense, and a card asks you only when
  it has doubts. Off until you switch it on.
- Skills: sets of them from git repositories, each at the commit you took. Per step you choose what an agent has to read,
  and per skill the files that make it one to read in a repository; the others are offered. If one is missing or broken,
  only the work that needs it waits, and says why. The steps of a piece of work show which skills each agent had.

### Changed

- Only an answer or Decline on a card of the factory counts: one that was taken back or ran out comes again.
- An agent takes a question back that became needless, so its work no longer waits for the answer.
- A newer form of GitHub's keys counts as a secret, too, in what is pushed and posted.
- A change to the agents' skills, prompts and tools in a repository (`.agents/`, `.pi/`, `.mcp.json`) needs a reason in its
  review and your yes before the merge, as one to `AGENTS.md` does.

### Fixed

- The sheet of a line's steps says since when the line is where it is, also when no step was written down yet, and its
  marks stand inside their box.

## [0.0.1]

The first version, an alpha.

### Added

- A factory in a place of its own, for one or more GitHub repositories; its sessions live there too.
- Tickets: written once, worked on in each of the repositories you choose, with a pull request in each.
- Three loops: Coding builds tickets and the issues labelled `factory`, Reviewing reads open pull requests, Shipping
  repairs the factory's own and merges them.
- Two things a review has to report before it can pass: each thing asked for was seen done, and the change's tests fail
  without it.
- Loops of your own below its three, from the plugin Loops, which comes along. Off switches them off too.
- The loops: a switch for each, and per repository the last and next run, what it did and what went wrong; Run now.
- The Board: Waiting for you, Working, Waiting for GitHub, Done, with links to GitHub and to the session, and a ticket's
  repositories in one group.
- What happened to each piece of work so far, under "More", "Steps" on its line of the Board: each step with its time,
  its reason and who took it, and the way it went marked in the table of steps.
- Pictures of the pages a change touches, before and after: on the merge card and the Board, and in a comment beside the
  review on GitHub. A switch per repository; in a public one it starts off, since GitHub takes no picture back.
- In the status line, the plugin Status: what is at work, what waits for you and what failed.
- A branch whose setup fails holds up no other work: its session merges what repairs it, or repairs it itself.
- Checks that were only cancelled run once more before anybody repairs them.
- The text of a pull request that the factory opened stays right: a repair or a review hands in a new one when it has to.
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
- A factory's settings in a repository of yours, as the same files. Once an hour it looks there and asks on one card which
  of the merged changes to take over; what you changed on its page can be proposed back as a pull request. A pull request
  in that repository never merges by itself.
- A copy of the settings beside the clones, written after each change: deleting a factory loses none of them, and a new
  one with the same folder offers them.
- When an update brings a new text for a loop where you have your own, a card asks which one to keep.
- Each setting says where its value comes from.
- A repository's own `.factory/setup` and `.factory/teardown`: they get a session's folder ready and tidy up after it, and
  the setup can install the repository's own git hooks, which run after the factory's. When it fails, a card says first
  what is wrong, and an agent can repair it.
- Chats in the factory's project hand their work to it: they have no tool that changes code and write a ticket instead.
  They read a piece of work whole, have it tried again and stop its agent. This is on unless you switch it off in the
  settings, for the whole project.
- Nothing starts while git on the agents' machine is older than 2.31, and the check of a repository says so.
- The label is made in each repository you add.
- A warning for each default branch that isn't protected on GitHub, where that is possible, and where a rule demands
  somebody else's approval.
