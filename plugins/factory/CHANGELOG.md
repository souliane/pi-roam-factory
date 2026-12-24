# Changelog

## [0.0.4]

### Changed

- The whole suite of tests runs once, on GitHub. Agents that build, review or repair run only the tests that reach the
  change, by name, also where a repository's own `AGENTS.md` asks for all of them. Where no workflow runs the tests,
  they still run them all, once. Before, each of them could run everything again.
- "Look for a newer one" says which skills could no longer be used, and why, before you take the newer set.
- A pull request is reviewed while its checks on GitHub still run, so their time is no longer added to the review's.
  A red one is still repaired first, and nothing is merged before the checks are green. A check that turns red during
  the review is repaired together with what the review found. A stranger's pull request and an update by Dependabot wait
  for green checks, as before.
- When a check turns red while a repair works, and that repair only answers, no second one of the same commit follows: a
  card asks you.
- A commit's checks count as done only once its workflows on GitHub are, on the default branch too: nothing is merged
  between two jobs of a workflow, and no card says that no check has run while one is about to start. A workflow that
  waits for a person's release on GitHub holds the merge until then. A red commit stays red.
- A review looks at its pictures as a person would who knows nothing of the change: a hole, something cut off, crowded or
  harder to read than before holds it up, also when everything asked for is done. Who builds looks the same way first.
- The second look at the files you named also asks what of a stranger's text ends up there, and what is done with it next.
- The next step begins as soon as the one before it is done: within seconds of what Factory knows by itself, and within a
  minute of what only GitHub knows. While GitHub says that little is left of your allowance, Factory looks less often and
  says so.
- The settings "How often each loop looks at GitHub" are gone, with `everyMinutes` in `factory.json`: what you set there
  no longer counts.

### Fixed

- The hook that looks at each push of an agent also refuses a passage of its private ticket, in a message or a file. What
  a ticket gives in quotation marks may be used: that is often the very text to put in.
- A name of several words in your private words is found however it is written, such as in two lines, with a hyphen or as
  one word, and in a file's name too.
- gitleaks looks at a push with its own rules alone. Nothing in the change can tell it to look away.
- An agent at work lost its work when Pi was started again while a skill that its step always reads couldn't be loaded,
  also one that waited for your answer. Now what an agent was told stands, and it goes on.
- The question of an agent whose work was stopped or given up stayed in the Inbox, and an answer reached nobody. It goes now.
- A pull request is reviewed whatever its files are called, also when a name begins with a colon.
- Agents that work as a user of their own could reach what other programs of the same machine listen on between ports
  20000 and 60999. Run `scripts/make-user.sh` once more where you used it. That ends what runs as that user just then.

## [0.0.3]

### Added

- One card, once, when nobody is signed in to GitHub on the machine; it goes by itself as soon as that works again.
- "Do this first" and "On hold" for a line of the Board or a whole ticket.
- Files to look at twice: name those about money or signing in in the repository's `.factory/look-twice`, a path or a
  pattern on each line. A further agent looks at each change of them for mistakes with security and money alone, after
  the review passed. The file counts as it stands on the default branch, and a change of it always needs your yes.
- Factory looks for itself, too, at the pages a review opens: what is cut off, too pale, or out of the keyboard's reach
  and wasn't before the change, stands in the review. It holds nothing up. With axe-core.
- When reviews find the same kind of mistake again in another pull request, its repair adds one line to `AGENTS.md` that
  would have prevented it. The line stands on the card before the merge, which then always asks.

### Changed

- A factory's settings can't be kept in a repository any more. What you took over from there stays as it is, and so do
  the files in it. Saving your settings as files and reading them in works as before. A simpler way is planned.
- Factory no longer keeps a copy of its settings beside the clones: the one that 0.0.1 or 0.0.2 wrote there, in the
  folder `.factory-settings`, holds your private words, your agents can read it and Factory needs it no more, so delete
  it.
- The list of private words stands in no settings file any more, only on the page. A file that has it is read without it,
  and says so. Before you delete a factory, note the words down.
- A new factory starts as Working, unless you choose otherwise. So it reviews the open pull requests that are there and
  posts on GitHub from the start; choose Off if you don't want that. A factory you have stays as it is.
- A skill says itself which files call for it, as `paths` in the head of its `SKILL.md`, the list that Claude Code reads,
  too. In a repository with such a file every agent reads it. The files you named for a skill in the settings no longer
  count, nor does `skillFits` in `factory.json`: write them into the skill. That goes for a list you had emptied, too: a
  skill with `paths` is read there again. "Look for a newer one" says where a skill would have to be read from then on.
- Such a skill never holds work up: if it can't be had whole, it is only offered. In 0.0.2 the work waited. One that a
  step always reads still holds it up.
- In 0.0.2 every agent had to read a skill called `ac-python` where there is a `pyproject.toml`, and one called
  `ac-django` where there is a `manage.py`, whosever set it came from and without anybody having chosen that. This is
  gone, since a skill says it itself now. The two in `souliane/skills` name their files since 23 December: if you have
  that set from before, press "Look for a newer one" at it and take it. Until then they are only offered.
- The row of a set of skills says when there is a newer one without being opened.
- When an update brings a new text for a loop where you have your own, no card asks any more: yours stays, and the
  difference stands under "Not as shipped".
- "Not as shipped" shows the lines of the files that differ. "Back to shipped" there takes back all of them at once,
  your own instructions and what you chose for a single step too, no longer one value at a time. It says first what
  goes, and asks. A single value you change in its row.
- "Merging" in the settings is now the question "How much Factory does by itself", with two answers. It says for which
  repositories it holds and what always asks.
- The skills a step always reads and the order of the sets of skills have no row any more: they stand in `factory.json`,
  under "As files". What you set goes on. When two sets have a skill of the same name, the page says which one counts.
- A workflow, a check's settings or a hook that moves elsewhere needs a reason in its review and your yes before the
  merge, as one that is deleted does.
- A card with more to say than fits on it says so.
- An issue or a ticket is done on the Board in the moment its pull request is merged.
- What waits for you counts the questions about no piece of work, too: a setup that fails, a sign-in that is missing.
- An open comment on a line by somebody without write access no longer holds a merge up: the card says whose it is, and
  your yes passes it over.
- In a public repository a card asks you before an agent tries an update by Dependabot, since that runs its new packages.
- When somebody loses write access while an agent works on their issue or pull request, the agent stops, nothing of it is
  posted, and a card asks you first.
- A stranger who changes their text again and again no longer brings you a card each time, but one a day at most. The open
  card says that the text has changed, and a yes there brings you the new one.
- A change to `CONTRIBUTING.md` needs a reason in its review and your yes before the merge, as one to `AGENTS.md` does:
  reviews go by both.
- A link in the place of `.factory`, `.github` or one of their folders needs a reason in its review and your yes before
  the merge, too.
- A skill with a character that nobody can see can't be used; the page says where it stands. Those that belong to an
  emoji are fine.
- The score shows its six figures only, no longer a list of what was merged lately.

### Removed

- Look before building: tried with real agents, it saved nothing, since whoever builds notices a needless ticket, too.
  When you update, a card about such a doubt goes and the work is built without your answer: if you don't want that,
  take the label off the issue or close the ticket first. If you answered such a card in your own words and the work
  isn't merged yet, write them into the issue: agents go by its text alone now.

### Fixed

- A pull request's text that quotes a private ticket no longer costs the finished work: the agent is told the passage at
  once and says it in other words. The steps then name Factory's own check, no longer GitHub.
- When an agent finds nothing to do on an issue, the card says that you can close it, and only then offers another try.
- What a merge card says about checks, setup and rules names a link as one, with where it leads, and a moved file as moved.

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
