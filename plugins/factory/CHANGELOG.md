# Changelog

## [0.0.7]

### Security

- The list of your private words, and of the names the factory finds by itself, is no longer put on the machine where
  agents work. The factory has the text of a change handed over and looks through it where Pi Roam runs. In the clone of
  a public repository a file of the factory held your words until now; it is written anew without them at the next look.
- A pull request that may bring a new package, or changes where packages come from (such as `.npmrc`), now asks you
  before the merge, also with "By itself". The card names what is new and gives the review's reason.

### Added

- **Any chat of yours can ask a factory for more, and a card decides.** In whatever project the chat is, its agent can
  ask that a factory merges by itself, works on one more repository, moves to another machine or folder, or runs a loop
  again. The program writes the card from what it read itself, it goes to you alone, and only your yes does it: for just
  what the card showed, for a day, and only if you may change that factory when you press. What gives the agents no more
  is done at once, without a card, and the chat hears how it is taken back: a loop off, or "Ask me" before each merge. A
  loop that a chat switched off it may have on again for a day; if it is still off then, a card asks.
- Below the Board you now see for each repository how many open issues are without the factory's label, and so are no
  work for it: "Open issues without the label in acme/shop: 12". Until now only GitHub showed that. There is nothing to
  do.
- One command updates these plugins, `scripts/update/update.sh`. It copies Pi Roam's data first and brings the old state
  back by itself if the new one does not run, where before you copied the data by hand. Read it in a checkout, then run
  it (see "Update" in the installation text).
- A repository can name files that you are always asked about before a merge, with a line such as `ask VERSION` in
  `.factory/look-twice`. Such a change is never merged by itself, and the card shows the changed lines. `ask **` asks
  before every merge there. Put the lines on your default branch.
- Every factory with a loop on gets one more, "Look back". Once a day it looks at what was put aside or went round, what
  you did by hand from outside and which cards were for nothing, and names two causes at most. It costs one run of a
  model on a day with something to look at. To stop it, switch it off. Deleting the factory removes it.

### Removed

- **The form "Write a ticket", its button and its command.** Tell a chat in the factory's project what you want and for
  which repositories, and its agent writes the ticket. Tickets themselves stay as they are, also those written before.
- What was left of the cards with which version 0.0.2 asked about settings from a repository, and of its look before
  building. Whoever still has 0.0.2 installs 0.0.6 first, which clears both away. Else a card about settings can't be
  answered or declined after this one, and stays until 90 days are over; an answered one shows a bare name in the
  Inbox's history in place of its text. The link to a session that looked at a wish stays on its line of the Board until
  the next agent begins, and a card about its doubts stays in the Inbox.
- **Dictation, the plugin with the two buttons beside Send** that wrote what you said and read answers aloud. The next
  update takes it away. Whoever wants to keep it doesn't update: every commit before this has it, version 0.0.6 too, but
  only together with the Factory of that time. A speech server that you set up for it runs on until you stop it, and its
  token stays in `~/.config/sts-server/env`.
- "Steps" on a line of the Board no longer says which skills an agent had.
- factory.json no longer holds the sets or the skills of a step. A file from before is read, and what it named is listed
  as left out.

### Changed

- A chat in the factory's project makes no ticket and no issue out of an idea that nobody ordered: it gives you its line
  for the pinned issue "Later", which you put there as a comment if you want to keep it.
- A look no longer asks GitHub whether the default branch is protected, which hardly ever changes: the check of the
  repository asks that. So looks take less of what GitHub allows in an hour. A protection that somebody takes away is
  told up to a day later than before.
- **More agents at work at once where the machine has room:** the next one starts half a minute after the one before, no
  longer two minutes. What an agent may still need of memory and disk is counted from its start, as before.
- A repository in which nothing is open is looked at once an hour, no longer every 15 minutes. A new issue or pull
  request there is seen as fast as before. So more of them fit into what GitHub allows in an hour.
- An agent takes out what its change makes needless, such as an old way, a helper or an option. The review says once
  where it could be done with less; that holds nothing up. An instruction of your own for a step doesn't have this.
- The agent that builds no longer runs the tests before it has changed anything. Nearly always none was red, and on a
  busy machine that run took minutes of every piece of work. It runs a test against the state before its change only
  where that one is red afterwards and it doesn't see why. An instruction of your own for coding keeps its text.
- **In a private repository, too, an agent's work is reviewed and repaired on your machine before its pull request is
  opened, and what is finished goes out together.** Each merge set all other pull requests back, and each had to be checked
  anew. Now one of the factory's is open at a time. What is finished meanwhile waits, and then up to five go out in the next
  one, a commit each, so that one run of the checks does for all. Where the repository allows it they aren't squashed.
- What doesn't fit onto what goes before it is repaired while that waits for its checks, not before its review is
  through: its commit could still change. What changes nothing any more isn't sent, and a card says so. "Do this first"
  goes out at once. What you have to let in holds the others back, however long it takes: a draft, one that needs an
  approval, and, with "Ask me", one whose card asks "Merge?". So there is one card for up to five pieces of work. Nothing
  waits for a pull request that waits for something else, such as a comment that only you can resolve, nor for one on
  hold, or one that got no further for six hours. What needs your eye goes out alone, and a ticket too.
- **While five finished pieces wait to go in, nothing new is begun in that repository**, and the line of the issue on the
  Board says so. In a public repository five open cards that ask "Merge?" count the same. What is at work goes on; "Do
  this first" and the repair of a red default branch don't wait.
- With "Ask me", one yes merges all that is in such a pull request. A file kept with Git LFS can't be sent this way,
  which a card says, and the commits aren't signed. The repair of a red default branch goes the short way as before.
  With git older than 2.38 they go out one by one.
- Only a real mistake sends a pull request back to an agent now: something asked for that is missing, a wrong result,
  money, security, lost data, a broken page, less checked than before, or what nobody can take back. Everything else,
  such as a missing test or a thing built twice, the review says once, and it holds nothing up. Each round costs another
  agent, another review and all of GitHub's checks. Name what else has to block in your `AGENTS.md`, under "What
  blocks".
- Finished pieces of work that each add a line to the same list, such as a changelog, go out together where your
  repository's `.gitattributes` says that this list keeps the lines of both sides (`CHANGELOG.md merge=union`). It takes git
  2.41 or newer. Without it the second one is repaired and reviewed once more.
- An agent that waits for your answer hears when you change the text of its issue, and goes on by that if the answer
  stands there. Before, only the card reached it. It hears that, and what another agent answers, between two commands
  while it works on something else, not only once it is through with that. A changed title alone it isn't told, nor a
  comment on the issue. The changed text of somebody without write access still asks you first.
- A comment that you wrote on a line held the merge until you resolved it, also when it had been met long ago. In a
  private repository a review that passes now says which are met, and the factory writes there what shows it and
  resolves them. One that waits for something or for you, or asks, stays open, as far as its words show that in English
  or German, and so does one that you wrote on after the review began, or under which somebody without write access
  wrote, too. A condition in other words the reviewer has to notice: write "wait" where a comment must stay.
- **Another agent answers the agents' questions first.** Most were about how to build something, in words only the code
  explains. Now a fresh agent that only reads answers what is about building, testing, naming or arranging, and what the
  product does, with how an amount is worked out or shown, where the issue, your ticket or a rule of the repository says
  it: the program looks for those words there itself. Its answer stands in the pull request under "Decided on the way". A
  new package, access, deleting, spending money, other people, publishing, a merge, checking less and who is asked still
  come to you, and in doubt it does, too.
- Before a card asks "Shall an agent try once more?" a fresh agent does. It is told why the others failed, and goes another
  way or asks you in one sentence what only you can decide. The card names every reason now, not the last one alone. A red
  default branch still asks as soon as before.
- A repair is asked only for answers that are still missing. It wrote "still fixed" below each old comment, round after
  round.
- A pull request of the factory's that changes nothing any more, such as when its repair took all of it back, is neither
  reviewed nor merged. One card asks whether to close it, and a yes closes it.
- A weakness that a review finds in a private repository is repaired like any other finding, and no card asks first. So
  it stands on the pull request now, where whoever reads can read the code, too; if you make the repository public one
  day, that gets public with it. A card still tells you alone that a key got out, since only a person can replace it, of
  a weakness that doesn't hold the change up, and of any in a stranger's change. In public repositories all stays as it
  was.
- A pull request of the factory's says how others do it where its agent looked. Before an agent builds the first of its
  kind in your repository, such as signing, a login or sending mail, or changes how a whole part works, it looks how
  others solved that, and says what it took, what it left out, and why. Where it didn't look, the pull request has no
  such part, and the review tells you where it had to look. Name the projects whose way you like in your `AGENTS.md`,
  under "Look at". If you wrote an instruction of your own for coding, add that `pull_request` wants `others` now.
- With "By itself", a change that touches its own checks no longer asks you each time in a private repository. A second
  agent looks whether less is checked afterwards, and has to name what still catches the same mistake; you find it under
  "Steps". The card comes where it finds less, or isn't sure, with its reason, and where a rule in `AGENTS.md` or
  `CONTRIBUTING.md` says more than how to build, test, write or find something there. A change of anything in
  `.github/`, of `.factory`, of `CODEOWNERS`, of `.gitleaks.toml` or of the agents' tools and skills still always asks
  you, and so does each of these in a public repository.
- A card comes to your Inbox up to twenty minutes after its reason, and never when that went away meanwhile, as many do:
  with a new commit, or with what is new on the default branch. On the Board you can answer from the beginning. The card
  still comes at once about a stranger's text, a red default branch and its repair, a weakness, and a missing sign-in to
  GitHub.
- A shell command of an agent that builds, reviews or repairs ends after 15 minutes, or after the time it asks for, 45
  minutes at most. One that never ended held a place until somebody looked at the machine, and tests without a limit ran
  for up to four hours. If your tests take longer in one command, say in `AGENTS.md` how to run them in parts.
- Such an agent no longer waits for GitHub's checks: a command that plainly does so is refused. The factory waits for
  them itself, and what turns red comes back to an agent. Repairs held places for up to an hour with that.
- While Pi Roam doesn't answer right after its start, a chat in the factory's project waits five seconds before its
  first change of a file, and then can make it. It stayed closed longer before. The next answer closes it again.
- A pull request gets five rounds of repairs in a row, not three, before it steps aside, so one that gets better with
  each repair is finished sooner. Six repairs in all stay the limit: after five in a row it is tried once more by
  itself, then a card asks. The card about a comment of yours that got no answer comes after five rounds, too. Nothing
  to do.
- An update by Dependabot in a private repository now asks you before an agent tries it, as in a public one. Answer the
  card to let it be reviewed or repaired.
- The card "Merge?" shows the review's reason behind each thing it lists, where no second agent has judged it. Where the
  card is full, the reasons are cut short.
- Where an issue or a ticket says how large its change may get, the agent that builds is told to keep to it. Beyond the
  most that is named, or twice what is reckoned with, it hands in the part that helps most and names the rest under
  "Left out" in the pull request, and the review doesn't count that as missing unless what is there needs it. It doesn't
  come back by itself: write down what you still want. Where no size is named, nothing changes. An instruction of your
  own for coding or reviewing keeps its text.
- Agents get the skills of your sets as Pi offers them: each by its name and what it is for, and they open what fits. No
  skill's text stands in what an agent is told any more, and skills can't be chosen for a step. There is nothing to do
  at the update; your sets and their commits stay.
- The shipped instructions for coding, reviewing and repairing tell agents to open the skills for the language and the
  framework first. An instruction of your own keeps its text: add that sentence if you want it.
- A set that can't be fetched no longer holds work up. Agents start without it, and the Board says so at the repository.
- Of two skills with one name the repository's own counts, then that of the set whose name comes first, no longer the
  set you put first.
- The settings show for each set its commit, GitHub's comparison with what is newer, "Take the newest" and removing it.
  They no longer list the skills or what a newer commit changes.
- A set with a link that leads out of it, or with characters nobody can see in a Markdown file or a file's name, is left
  out whole.
- While `.factory/look-twice` can't be read as a list, you are asked before every merge of that repository. Before, only
  a second agent looked, and with "By itself" the change was still merged. Fix the file as the warning in the settings
  says.
- An issue with the label that GitHub shows as "Blocked by" an open one now waits: no agent starts, a stranger's brings
  no card yet, and the Board says "Waits for #12". It begins by itself once all that block it are closed. To have it
  begin before that, take the mark away on GitHub.
- A repair that can only get green once another piece is merged says which one and asks you nothing. An instruction of
  your own for repairs doesn't say this: add "Can only another piece make it green? Then commit nothing, ask nobody, and
  say in your answer which one, by its number."
- A chat in the factory's project that is asked for a piece that needs another one first says so, and offers to write
  the ticket after that one is merged, or to go by a GitHub issue that you mark as blocked and label.
- In a private repository that merges by itself, you were asked to merge when a test went because your issue or ticket
  ordered that what it tested goes or changes. Now the second agent may quote that order, and where the factory finds it
  there, this test brings no card. The review on GitHub names it.
- The title of an issue with no text below it no longer counts as a written text, neither for a test that goes nor for
  an agent's question. Write the sentence into the issue's text.
- A change of `.gitleaksignore` asks you before the merge, as one of `.gitleaks.toml` does.
- A review now names, for each fault that blocks, every other way to the same wrong result, and the repair begins with
  that list, so that fewer rounds are needed for one fault. A review and a repair may take longer by it.
- A review or repair instruction of your own doesn't get these words. To have them, add to yours for reviews: “For each
  finding that blocks, look for every other way to the same wrong result: who else calls it, the other rows of a table,
  the other states, the other kinds of input or set-up, and whatever else the same rule has to hold back. Try each. In
  the finding's text, behind what is wrong, write "The same elsewhere:" and list them all, those that are wrong and
  those you found right, each with what you tried; or say that there is no other. Go on after the first fault: what the
  next review finds in this same commit costs a whole round.” And to yours for repairs: “A list of other ways is where
  you begin, not where you end: add those it lacks. Repair the cause, so that all of them are right, and give each a
  test where one can fail. Before you hand in, go through the list once more, and say in your answer what came of each.
  Of what stands in `private_findings` nothing goes into `answers`: they are posted on GitHub.”
- In a private repository a pull request of the factory's that is being repaired no longer holds back finished work,
  which goes out beside it. Where one of the two is merged first, the other is brought up to date once before its merge,
  so it gets one more run of its checks and one more review.

### Fixed

- **When GitHub refuses because it was asked too much, Factory holds back,** whether a glance, a look of a loop or a check
  heard it: for some six minutes one loop looks every three minutes, and no check that failed or warned is repeated. What
  you press still goes at once. You read "GitHub asks for a pause (rate limit). Factory tries again by itself." and no
  longer the end of GitHub's long message, which said nothing about that. The notice on a repository now fits every
  such case: "GitHub wants to be asked less often for now, so Factory looks for news less often until that is over."
- A check whose machine was lost, or never came, is a failure to GitHub like a failed test. The agent that was to repair
  it found nothing and asked you how to start it again. Now it starts that run once more, commits nothing and asks
  nothing. Not on the default branch, where a run may deliver, and not in a public repository, where it has no sign-in
  and only says which check it was. An instruction of your own for repairing doesn't have this.
- A finished piece that isn't on GitHub yet no longer steps aside because others merged. In a private repository each
  repair for nothing but such a clash counted as if its review had found a mistake, so after six a card asked, with the
  reason that comments on it were still open. Now it counts as for a pull request on GitHub: as none of the rounds
  or the six repairs, and it steps aside after ten of them, saying that it clashed again and again.
- **No card takes words any more that nobody reads.** Whoever answered "Nobody is signed in to GitHub" in words got the
  same card again, and the words were gone. Now one answer is enough, and there is no second card until GitHub has
  answered in between or the factory was off. The card has no field, and "I know" in the place of "Look again": the
  factory looks by itself, and the card goes by itself. It says so first, and names the factory and the machine.
- "Merge" and "Send it" can't be pressed while there are words in the field, and the card says why. It was merged or
  sent, and no agent read what you wrote, though it may have said what to change first. The same holds for "Try again"
  and "Start without it" on the card about a setup that fails.
- A factory with no loop on puts no new card in your Inbox. What waits is asked once a loop is on again.
- An agent in a chat that asks about a piece of work read "building" also while that waited. Now it reads "waits".
- The notice that no model is chosen stayed after you had chosen one, when the work that waited for it had been taken back
  meanwhile. Nothing was held up by it. Now it goes within two minutes.
- A check that failed or was cancelled, and passed when it ran again on the same commit, such as after the text of a pull
  request was put right, no longer counts as red. GitHub's own sum counts it for ever, so good work wasn't merged and agents
  were sent to repair nothing. Only a later pass of the very same check takes a red one back: one that was left out or
  cancelled doesn't, nor does the same name in another workflow or for another event.
- A press on "Merge" could merge a pull request you hadn't read: when a card goes, the Inbox shows the next one by itself,
  with its button at the same place. The button says which one it merges now, such as "Merge #228", and a card that has
  just appeared takes no press for two seconds on a button that acts.
- A session you have open stays in the list of chats when Pi starts again: its page has ten minutes to be back, where it
  had ten seconds. So the finished ones from before a start stay that much longer.
- A comment of yours on a line starts a repair at once, also below an agent's answer, where the work had stepped aside,
  or where a card asks about that. It could lie for six hours before. If no repair answers it, a card brings it back to
  you. One that you write while an agent is still at work on that thread is seen by the next review only. What you write
  below a finding while its review is at work isn't closed with that finding.
- When the repair of a red default branch steps aside, a card asks you at once: "The repair of main is stuck". What its
  agent wrote last on the pull request stands there, too, if it wrote anything. All other merges wait for it, and it
  could lie for up to six hours, twice, without a word.
- A review that passed begins the count of repairs in a row anew, so a pull request no longer steps aside for a check
  that turned red long after its reviews had passed. After six repairs in all a card asks you, whatever came of them and
  whatever was written or pushed meanwhile. Its answer begins that count anew, and so does a chat's `try_again`.
- A pull request that stepped aside for want of a repair is reviewed again at once when somebody answered or closed what
  was left and its checks are green. It lay for up to six hours all the same. One whose agents ended without changing
  anything still waits for its next try.
- An agent's answer on a line is posted also where the same few words, such as "Done.", stand there already as an answer
  to an earlier comment. It got lost, and the comment counted as unanswered.
- In a public repository, a pull request that was set aside with nothing left but a red check goes on once that check is
  green again, and is reviewed. It lay until the default branch moved on or six hours were over, although the Board said
  it would go on at once.
- A long note of the second agent no longer pushes other things off the card "Merge?". It is cut short instead.
- A pull request that was red and that Factory brought up to date is reviewed only once the checks of its new commit are
  done, at the latest an hour after that commit. It was reviewed beside them at once, so where the same check failed
  again the review was for nothing and the repair waited for it.
- A chat in a factory's project can use helpers (subagents): it starts them, writes to them, stops them and gets their
  reports. It was refused and told to write a ticket. Neither the chat nor its helpers can write a file or run a
  command.
- A finished piece that no longer merges into the default branch is repaired before its review, not after it, and in a
  private repository also while it waits. You do nothing; it needs git 2.41 or newer on the agents' machine, else all
  stays as before.
- Where the factory held back the commit of a repair, what the review before had found and the repair had answered was
  dropped. The next review now judges those answers. You do nothing.
- A question about what your product does could be settled by a heading or a list item of one word, which says nothing.
  A quoted text now counts only with four words or more; with fewer you are asked. If a shorter rule of yours should
  count, write it as a longer sentence.
- In work that isn't on GitHub yet, a file that became a symlink, or stopped being one, made Factory read each file
  behind it with another file's lines, and the last file's lines not at all. Each file is read with its own lines now.
- The line of a draft on the Board didn't say that nothing goes on with it: with something to repair it said that it
  waited for Shipping. It now says that it is a draft, how many finished pieces wait behind it, and what to do: mark it
  ready for review on GitHub, or put it on hold.
- An agent that repairs a pull request is told to open the skills while it sets up. It read that only once it came to
  the fix, and often changed code without them. An instruction of your own for repairs keeps its text: put "Before you
  change code, open the skills listed for its language and framework." into "Set up", right before the step that begins
  with "Read `AGENTS.md`", and take it out of "Fix".
- A conversation that Pi couldn't shorten paused the whole factory, as if the model couldn't be reached. Now it is a
  failed try of that one piece, which gets a fresh session, and the other work goes on. You need to do nothing.
- In a private repository that merges by itself, you could be asked to merge more often where the second agent had no
  issue or ticket to quote, for example where the issue lacked the factory's label. There it is now told what it was
  told before it could quote at all.
- A change that silences, repeats or skips a check in more common ways, such as `nosemgrep`, `--reruns`, `.skipIf(` or a
  new `conftest.py`, passed like any other. Its review now has to give a reason for each.
- With "By itself", a pull request that already asks "Merge?" is now merged and its card goes, once nothing is left to
  ask about: after you switch from "Ask me", once a stranger's comment is resolved, or when a check has run and is
  green. What still has a reason to ask keeps its card.
- A piece of work above one that was merged as one commit no longer counts what that one brought as its own. You got a
  card about weaker checks in files that the default branch already had.
- In a private repository a finished piece that was repaired to fit onto an open pull request waits until that one is
  merged or closed. It could go out before it and take that one's unmerged work along as its own.
- A pull request that was repaired six times and then only clashes with what others merged, or is behind, is repaired,
  reviewed again and merged. It stepped aside and a card asked you about it, though nothing was wrong with it. A card
  that is there already stays until you answer it.
- A repair that had to wait, say for a free agent, could be counted as one of the six, or be set aside, while GitHub was
  still working out whether the pull request fits. It waits for GitHub's answer now.

## [0.0.6]

### Changed

- **In a public repository nothing of the factory's own gets onto GitHub before it was reviewed on your machine.** An
  agent builds and hands in, another one reviews that very commit, and repairs happen here, too. What passed goes out as
  one commit, sent by the factory, never by an agent: the messages and detours on the way stay here. Private repositories
  go as before.
- Of a review in a public repository GitHub gets one sentence, also on a pull request by somebody else. What it found
  stands on the Board, under "More", "Steps", for those who may answer the factory's cards. The switch "Pictures on
  GitHub" is there for private repositories alone.
- Before that review, and once more before it is sent, a program looks through commit, title and texts for what must not
  be public: secrets, your private words, and what this machine knows by itself, such as the names of your private
  repositories and projects, its own names, folders and addresses. A name that is an ordinary word is shown to the
  reviewer instead. The reviewer says in the report what a stranger would learn from the change.
- The agents of a public repository aren't signed in to GitHub, and their git can't push. They get no skills from a private
  set and nothing you wrote for the factory's own place; your own text for a step still counts. A change of `.github/`
  asks you before it is sent.
- What else is different for a public repository stands in `docs/your-repository.md`: the commit isn't signed, a hook of
  its own for pushes no longer runs, `.factory/setup` has no sign-in to GitHub, an `AGENTS.md` in a folder above the
  clones keeps agents from starting, and files kept with Git LFS can't be sent, which a card says.

### Fixed

- While the default branch is red, no agent repairs a pull request for a red check, a conflict or new commits alone, and
  GitHub merges that branch into none. Before, they got its fault as well, and agents worked on that in each of them.
- The repair of a red default branch gets the next free place, and so do the review and the repairs of its pull request:
  nothing is merged until it is done. Before, it came last. One such repair at a time, and not its second tries. Only
  what you put first in another repository comes before it.
- An agent that repaired a pull request hands in as soon as it has pushed. Some waited for GitHub's checks, up to an hour,
  and kept their place meanwhile. Who has an instruction of their own for that step adds: "Hand in at once after your
  push; never wait for GitHub's checks."

## [0.0.5]

### Added

- Every card of the factory in the Inbox takes an answer in your own words, below its buttons. On the card that asks to
  merge, they are what to change first: an agent repairs the pull request, it is reviewed again and the card comes back,
  and says why if nothing was changed. Words never merge it. While the factory is at the pull request again, that card
  stays, so that what you are writing isn't lost; it says that its buttons count for nothing then, and goes once the
  pull request is no longer the factory's. About work by somebody without write access only a button decides, also when
  it is stuck, so that words alone never start an agent on their text; so does a card about stuck work that was open
  before the update. On the other cards words are a yes, or have somebody else's pull request reviewed again, and an
  agent goes by them above the text of the issue. A button pressed with words in the field decides, and the words go
  along; with "Leave it" or "No" they stay as the reason in the line's steps. The factory posts no passage of your words
  on GitHub; a few of them, such as "Rename the button", can still stand there, in the list a review posts of what was
  asked.

### Changed

- Fewer cards. Work that didn't come out no longer asks you at once: it steps aside, says why on the Board and is tried
  again by itself, once the default branch moves on or after six hours, and once more after that, by an agent that knows
  how the last one ended. Only then a card asks, one for up to eleven such pieces of a repository, and your answer
  counts for each that it names. The repair of a red default branch is tried again without a wait.
- A repair for nothing but a conflict with the default branch no longer counts as one of the three rounds, since others
  caused it: only where the same conflict is left though that branch stood still. After ten of them it steps aside.
- A pull request of the factory's whose checks fail, or that has to be up to date, and that may lack only the newest
  commits of its target has GitHub merge those into it, before an agent starts: no agent, and no round. Where its check
  is red again after that, an agent repairs it.
- "Do this first" also has work that was set aside tried again at once, and so does the chat's tool `try_again`.
- A red default branch is repaired at once, without a question.
- Closing a pull request of the factory's is an answer: its work ends there, and goes on when you open it again.
- While GitHub says that little is left of your allowance, at most one look in three minutes starts for what is new on
  GitHub or due by time. What Factory knows by itself goes on.
- "Agents at once" is gone: Factory starts as many agents as the machine's memory, disk and processors carry, one after
  the other, ten at most. A number you had set no longer counts. On a large machine work is done sooner, and an AI
  subscription's allowance is used up sooner, too. A small one gets fewer agents than the two of before: with 8 GB of
  memory and 4 processors the second starts from about 5.5 GB free, with 4 GB there is always one.
- A session leaves the list of chats as soon as its agent is done, not only when its pull request is merged or closed. In
  the list are those at work and those that ask you something in the session. One you have open stays, also over a
  reload, and goes ten minutes after you left it. The finished ones that stand there now go, too. The Board, a line's
  steps and a card still lead to each, and bring it back first; ten minutes after you left it, it goes again. It is
  deleted as before.
- An agent that builds may take its pictures with Playwright's own browser, too, where the tests bring none.

### Fixed

- A card about stuck work goes once its pull request is open again, whichever loop sees that first. Before, it stayed
  until Coding looked.
- Agents are told to give every command a time limit, so that a test that never ends doesn't hold up their work for
  hours.
- An agent on a second look runs tests by name alone, as the others do.
- A review compares a change with its target branch as that is on GitHub now. It could be an older state before.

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
