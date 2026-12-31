# What the factory does

One line for each thing it does, and only what is there; what isn't there yet stands in [what is planned](planned.md). A
program is to read this list one day and try every line in your own factory, so what it says stands here once and
nowhere else.

A test in this repository shows each of these. The tests play GitHub and the model, and [not everything has been tried
for real](safety.md#what-nobody-has-tried-yet).

## Building

- Turns an open issue with the label into a pull request
- Turns a ticket into a pull request of its own in each repository chosen
- Begins an issue that GitHub shows as “Blocked by” open ones only once all of them are closed, and says on the Board
  which it waits for
- Looks first how others solved it, before it builds the first of its kind in a repository or changes how a whole part
  works. Where it looked, its pull request says what it took and what it didn't
- Takes "nothing to do here" with a reason as the end of a ticket, and asks a person when an issue needs nothing
- Takes what you say about whose turn it is: "Do this first", or "On hold"
- Begins nothing new in a repository while five finished pieces of work wait to go in, unless you said "Do this first" or
  it repairs a red default branch
- Clones a repository that isn't in the folder yet, and gives each piece of work a git worktree of its own
- Gives each session a name, ports and a database name that hardly ever meet another's
- Removes the containers and databases that carry a session's name when its folder goes, and on Linux ends its programs
- Tries again after a session without a result. Then the work steps aside and is tried again by itself: once the default
  branch moves on or after six hours, once more after that, and then at once by a fresh agent that knows why the others
  failed and looks for another way. Only then a card asks, one for up to eleven such pieces
  of a repository
- Takes a pull request of its own that somebody closed as a no, and goes on with it when it is opened again
- Sets a session's folder up and tidies it afterwards, with two programs the repository brings along
- Has Pi offer an agent the skills of your sets beside the repository's own, and those of public sets alone in a public
  repository
- Starts an agent without a set that can't be fetched, and says so
- Takes a newer version of a set of skills only when a person says so

## Reviewing

- Reviews each new commit of an open pull request in a fresh session, also while its checks still run; one with a red
  check is repaired first, and a stranger's pull request and an update by Dependabot wait for green checks
- Waits for the new checks before it reviews a red pull request that it brought up to date, an hour at most
- Reviews and repairs its own work on your machine, before any of it is on GitHub, and sends exactly what passed
- Has one of its pull requests on its way at a time in a private repository. What is finished meanwhile goes out
  together in the next one, up to five pieces of work, a commit each
- Sends what is finished past one of its pull requests that is being repaired. Two in repair hold it back, and so does a
  red default branch
- Keeps back a finished piece that was repaired to fit onto one of its open pull requests, until that one is merged or
  closed
- Keeps the others back however long a person has to let that one in: a draft, one that needs an approval, or one whose
  card asks "Merge?" where you are asked before each merge
- Repairs what doesn't fit onto the pull request before it while that one is still checked
- Tries before each review of a piece that isn't on GitHub yet whether it still merges into the default branch, and has
  it repaired first where it doesn't; in a private repository also while it waits, finished. Not while that branch is red
- Refuses a pass whose report leaves out something asked for, or a test that failed without the change
- Sends a pull request back only for a real mistake, and for what the repository names under "What blocks", and has its
  reviewer name every way that leads there, for the repair to go by; says everything else once
- Finds by code what a change weakens about its own checks, and refuses a pass without a reason for each
- Looks for that, and for what people see and which files you marked, without each file that the default branch has in
  just this form already, such as what a pull request below brought and was merged meanwhile
- Has a further agent look for mistakes with security and money alone, when a change that passed touches files you
  marked, and name every way that leads to each one
- Adds a line to `AGENTS.md` when reviews find the same kind of mistake again in another pull request; you see it on the
  card before the merge
- Posts the review on GitHub once, with its findings at their lines, and closes the findings of the one before; in a
  public repository one sentence, and shows the findings on the Board, under Steps, to those who may answer its cards
- Throws a verdict away when a newer commit came during the review
- Resolves a person's comment on a line of its own pull request, in a private repository, once it was answered and a
  review that passed found it met, and says there what shows it. Leaves open one that waits for something or for you, or
  asks, as far as its words show that in English or German; one that was written on since; and one under which somebody
  without write access wrote, too. A condition in other words is the reviewer's to notice
- Repairs a weakness in safety in a private repository like any other finding, and says so on the pull request
- In a public repository, and in a stranger's change, tells a weakness to a person on a card and keeps it out of the
  posted review; in its own work for a public repository has it repaired before anything is there, and shows it under
  Steps
- Always tells a person alone that a key got out, and of a weakness that doesn't hold the change up
- Shows a changed page before and after on the pull request in a private repository, unless you switch it off
- Shows the same on the Board and on the card that asks for the merge
- Finds by code what a change newly breaks on a page: cut off, too pale, out of the keyboard's reach; says it, holds
  nothing up

## Answering

- Takes an answer in your own words on each card with a choice, beside the buttons; about a stranger's text only a
  button decides
- Holds back a button while there are words in the field that nobody would read, such as "Merge", and says why
- Asks nothing in the Inbox while no loop is on
- Takes words on the card that asks to merge as what to change first: it repairs, reviews again and asks again
- Hands what you wrote to the agents that build, review and repair, above the text of the issue, and never posts it
- Shows what you wrote in the steps of the piece of work
- Tells an agent that waits for your answer when the text of its issue was changed, since the answer may stand there;
  not of a changed title alone, nor of a comment on the issue

## Its agents' questions

- Has another agent answer a question of one at work, when it is about how something is built, tested, named or arranged,
  or about what the product does, with how an amount is worked out or shown. That one only reads, and its answer stands in
  the pull request, where the review judges it
- Takes an answer about what the product does only where a text says it: the issue, your ticket, or `AGENTS.md`,
  `CONTRIBUTING.md`, the README or a file below `docs/`, as it stands on the branch the work goes to. The other agent hands
  in the words, four at least, the program finds them there, and the pull request names them, those of a ticket never.
  The text of an issue that a loop opened doesn't count, nor the title of one with no text below it
- Asks you as before about everything else: a new package, more access or a key, deleting, spending money, other people,
  publishing, a merge, checking less, who is asked and what runs by itself. The program goes by what the agent says, by the
  words of the question and by whether the change touches `.github/`, `.factory` or `CODEOWNERS`; one sign is enough, and
  so is a doubt of the agent that answers
- Asks you from the third question of a piece of work on, when it is the last try, when you sent the work back with words,
  about a stranger's text, and in the repair of what a review keeps off GitHub, which in a public repository is all that
  it found. In a public repository a question that holds something private is yours at once

## Repairing and merging

- Lets one branch whose setup fails hold up no other work, and has it merge or repair that first
- Runs a check once more that was only cancelled, before anybody repairs it
- Has a repair start a run once more where a check got no machine or lost it, which GitHub calls a failure like any
  other: without a commit or a question, and never on the default branch. In a public repository the agent has no
  sign-in and only says which check it was
- Repairs a failing check, a conflict and open findings of its own pull requests, and takes a repair's report only with
  an answer to each open comment
- Repairs what a review found without waiting for the checks; one that turns red during the review goes into the same
  repair
- Keeps the text of its own pull requests right, when a repair changes what they do or a review finds it wrong
- Stops after five repairs in a row that no review let pass, tries again later, and then asks; after six in all it asks
  at once, unless nothing but a conflict is to be repaired: such repairs have a limit of their own, ten
- Merges exactly the reviewed commit, after a yes or by itself. By itself it also merges what asked "Merge?" already,
  once nothing is left to ask about, and takes the card back
- Asks before the merge, whatever the rule, when there are no checks, or when the change touches anything in `.github/`
  or `.factory`, or the agents' tools and skills. Where it touches tests, the settings of checks or the rules in
  `AGENTS.md`, a second agent first says in a private repository whether less is checked afterwards; the card comes
  where that is so, or where it isn't sure
- Counts no test as lost there that goes because your issue or ticket orders that what it tested goes, or is otherwise
  from now on. The second agent quotes that sentence, four words at least, the program finds it, and the review on GitHub
  names it, of a ticket only that it says so. The pull request's own title and text don't count, nor an issue that has a
  title alone, or that a loop or somebody without write access wrote
- Asks before the merge when a change may bring a new package, or changes where packages come from
- Asks before the merge when a change touches a file that the repository names with `ask` in `.factory/look-twice`, and
  shows the lines that changed
- Takes checks for done only once every workflow of the commit is, so one that waits for a person's release on GitHub
  holds the merge
- Reviews and merges updates by Dependabot that change nothing but packages like its own, after your yes to each
- Has GitHub bring a pull request of its own up to date that lacks nothing but the newest commits of its target
- Has GitHub bring a pull request of its own up to date before the merge, once, where another of its own was merged while
  it was open, in a private repository
- Merges nothing more while the default branch is red, and has an agent repair it, without a question
- Says so when GitHub demands somebody else's approval, and leaves the merge to them
- Merges no pull request of its own that changes nothing any more: a card asks whether to close it
- Removes worktree and branch after the merge, and keeps for some days what holds unsaved work

## Keeping things apart

- Asks before an agent gets an issue or a pull request by somebody who can't write to the repository
- Asks again when that text or commit changed
- Hands an agent no more of such a text than the card showed
- Leaves comments by such people out of what an agent is handed
- Never merges a pull request by such a person, and gives its reviewer no shell
- Tries what the agents' user may do on the machine, and warns of it
- Refuses to start while git on the agents' machine is older than 2.31, and says which version it found
- Refuses a push to another branch than the session's own, over somebody's commits, or with a secret in it; in a public
  repository lets no agent push, and signs none in
- Keeps your private words out of public repositories, and the names it knows by itself, such as those of your private
  repositories, projects and machines; tells the reviewer of those that are ordinary words
- Asks before it sends a change of `.github/` to a public repository
- Gives its sessions only the tools their work needs, and none that reach other sessions or Pi's plugins
- Closes the tools that change code to the chats in its project, unless you switch that off

## Running

- Goes on within seconds when an agent hands in, when you answer a card and when a place for an agent becomes free
- Sees within a minute what is new on GitHub, and takes no more than half of your sign-in's allowance for ten
  repositories
- Looks less often and repeats no failed check while GitHub says that little is left of that allowance or refuses,
  and says so
- Starts as many agents as their machine can carry, one after the other: the repair of a red default branch before
  all, then repairs, then reviews, then new work
- Begins no further agent while the machine is short of memory or disk, or its load leaves no processor free, and says
  so; where none works, the load holds nobody up
- Never has two agents at one piece of work or on one branch
- [Runs each command of an agent](settings.md#how-the-machine-is-shared) at the lowest priority, on half of the
  processors that are free and two at least, so that a test runner starts that many workers
- Ends an agent's command after 15 minutes, or after the time it asks for, 45 at most, and refuses one that plainly
  waits for GitHub's checks
- Waits when the model can't be reached, after some ten minutes of further tries where it is only overloaded, and goes
  on by itself, an hour after it is back at the latest; only an outage of more than about three hours counts as a
  failed try
- Starts nothing while no model is chosen, says so, and goes on by itself once there is one
- Goes on after a restart without starting anything twice
- Takes each session out of the list of chats as soon as its agent is done, so that only those at work or asking you
  stand there; the Board still leads to it and brings it back, until it is deleted
- Shows a failed look at GitHub as a failure, never as "nothing to do"

## Loops of your own

- Runs your instruction every so many minutes, or on chosen days at an hour, in a fresh session
- Gives each run the last three results, so that it needn't repeat itself
- Leaves the result as a document with a notice in the Inbox, and says "nothing new" only on its line
- Takes an answer on that notice, by a tap on a suggestion or in your own words, has the session of that run go on with
  it, and brings what came of it as a card
- Opens an issue by itself for what it is sure of, in a private repository, and asks about the rest; none while ten
  such issues are open
- Comes with a loop that tidies the issues of a private repository once a day: closes the done and the double ones, and
  keeps ten open beside those in hand, the others on one list
- Makes up once for the times that passed while the server was down

## Looking back

- Gives each factory one more loop, "Look back", once it has a machine, one of its loops is on and a model is there. It
  is on by itself, at 05:30 in the server's time zone, and costs one run of a model on a day with something to look at.
  To stop it, switch it off. Deleted, it doesn't come back, and it goes with its factory
- Counts without a model what went round or was put aside, what somebody did by hand from outside (gone and back within
  an hour, a push to one of its branches, "Try again"), and which cards were for nothing. It starts no run when nothing
  new did
- Has an agent name two causes at most, with the pieces that show each and the smallest remedy. It opens no issue by
  itself
- Lists nothing of a public repository where the factory has a private one, nothing that somebody without write access
  wrote, and of a ticket no words

## Seeing and changing

- Shows on the Board what waits for you, what is at work, what waits for GitHub and what is done, each with its reason
- Says below the Board how many open issues of each repository don't have its label, and so are no work for it
- Shows how it works, step by step, from the table the engine uses
- Shows what each piece of work went through, step by step
- Counts what became of the work, this month beside the one before
- Tells any session of yours how it stands, when you ask or write `@Factory`
- Lets a chat in its project write a ticket for several repositories, read a piece of work whole, have it tried again
  and stop its agent
- Has such a chat give you a line for the issue “Later”, instead of a ticket, for an idea that nobody ordered
- Shows in the status line on every page what is at work, what waits for you and what failed
- Switches all its loops off at once, with "Off" at the top of its page; a chat can switch coding, reviewing and shipping
  off for you
- Shows what differs from the shipped settings, and takes all of it back at once after it has asked
- Saves its settings and texts as files, and reads them in after showing what would change
- Has a model, how hard it thinks and a time limit of its own for each step
