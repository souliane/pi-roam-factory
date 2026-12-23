# What the factory does

One line for each thing it does. A program is to read this list one day and try every line in your own factory, so what
it says stands here once and nowhere else.

- **works today**: the code does it, and a test in this repository shows it. The tests play GitHub and the model; what a
  real model makes of its instructions is another question, and the [evals](../evals/README.md) are there for it.
- **target**: not built, or not joined up yet. Don't count on it. [What is planned](planned.md) says more of the bigger
  ones.

## Building

| What | State |
|:--|:--|
| Turns an open issue with the label into a pull request | works today |
| Turns a ticket into a pull request of its own in each repository chosen | works today |
| Takes "nothing to do here" with a reason as the end of a ticket, and asks a person when an issue needs nothing | works today |
| Looks whether an issue or a ticket still makes sense before it is built, and asks you when it doubts that, where you switch it on | works today |
| Clones a repository that isn't in the folder yet, and gives each piece of work a git worktree of its own | works today |
| Gives each session a name, ports and a database name that hardly ever meet another's | works today |
| Removes the containers and databases that carry a session's name when its folder goes, and on Linux ends its programs | works today |
| Ends a session's programs on a Mac | target |
| Tries again after a session without a result, then says that it is stuck | works today |
| Sets a session's folder up and tidies it afterwards, with two programs the repository brings along | works today |
| Gives an agent the skills chosen for its step, and those that a file in the repository asks for | works today |
| Holds a piece of work up while a skill its agent has to read is missing or broken, and says why | works today |
| Takes a newer version of a set of skills only when a person says so, after showing which skills change | works today |

## Reviewing

| What | State |
|:--|:--|
| Reviews each new commit of an open pull request in a fresh session, once its checks are green or when it has none | works today |
| Refuses a pass whose report leaves out something asked for, or a test that failed without the change | works today |
| Finds by code what a change weakens about its own checks, and refuses a pass without a reason for each | works today |
| Posts the review on GitHub once, with its findings at their lines, and closes the findings of the one before | works today |
| Throws a verdict away when a newer commit came during the review | works today |
| Tells a weakness in safety to a person on a card, and keeps it out of the posted review | works today |
| Shows a changed page before and after on the pull request: in a private repository, or where you switch it on | works today |
| Shows the same on the Board and on the card that asks for the merge | works today |

## Repairing and merging

| What | State |
|:--|:--|
| Lets one branch whose setup fails hold up no other work, and has it merge or repair that first | works today |
| Runs a check once more that was only cancelled, before anybody repairs it | works today |
| Repairs a failing check, a conflict and open findings of its own pull requests | works today |
| Keeps the text of its own pull requests right, when a repair changes what they do or a review finds it wrong | works today |
| Stops after three rounds of repair and asks | works today |
| Merges exactly the reviewed commit, after a yes or by itself | works today |
| Asks before the merge when there are no checks, or when the change weakens some or touches what agents are told, whatever the rule | works today |
| Reviews and merges updates by Dependabot that change nothing but packages like its own | works today |
| Merges nothing more while the default branch is red, and offers to repair it | works today |
| Says so when GitHub demands somebody else's approval, and leaves the merge to them | works today |
| Removes worktree and branch after the merge, and keeps for some days what holds unsaved work | works today |

## Keeping things apart

| What | State |
|:--|:--|
| Asks before an agent gets an issue or a pull request by somebody who can't write to the repository | works today |
| Asks again when that text or commit changed | works today |
| Hands an agent no more of such a text than the card showed | works today |
| Leaves comments by such people out of what an agent is handed | works today |
| Never merges a pull request by such a person, and gives its reviewer no shell | works today |
| Tries what the agents' user may do on the machine, and warns of it | works today |
| Refuses to start while git on the agents' machine is older than 2.31, and says which version it found | works today |
| Refuses a push to another branch than the session's own, over somebody's commits, or with a secret in it | works today |
| Keeps your private words out of public repositories: in pushes, pull requests and reviews | works today |
| Gives its sessions only the tools their work needs, and none that reach other sessions or Pi's plugins | works today |
| Closes the tools that change code to the chats in its project, unless you switch that off | works today |
| Signs in to GitHub as itself, for the repositories you choose and no others | target |

## Running

| What | State |
|:--|:--|
| Looks at each repository at its interval, or when you press Run now | works today |
| Keeps to the number of agents at once, over all repositories, and starts repairs first, then reviews, then new work | works today |
| Waits while the machine is short of memory, disk or processors, and says so | works today |
| Waits when the model can't be reached, and goes on by itself without counting a try | works today |
| Starts nothing while no model is chosen, says so, and goes on by itself once there is one | works today |
| Goes on after a restart without starting anything twice | works today |
| Shows a failed look at GitHub as a failure, never as "nothing to do" | works today |
| Is told by GitHub at once when something changes | target |

## Loops of your own

| What | State |
|:--|:--|
| Runs your instruction every so many minutes, or on chosen days at an hour, in a fresh session | works today |
| Gives each run the last three results, so that it needn't repeat itself | works today |
| Leaves the result as a document with a notice in the Inbox, and says "nothing new" only on its line | works today |
| Makes up once for the times that passed while the server was down | works today |

## Seeing and changing

| What | State |
|:--|:--|
| Shows on the Board what waits for you, what is at work, what waits for GitHub and what is done, each with its reason | works today |
| Shows how it works, step by step, from the table the engine uses | works today |
| Shows what each piece of work went through, step by step, and which skills each of its agents had | works today |
| Counts what became of the work, this month beside the one before | works today |
| Tells any session of yours how it stands, when you ask or write `@Factory` | works today |
| Lets a chat in its project read a piece of work whole, have it tried again and stop its agent | works today |
| Shows in the status line on every page what is at work, what waits for you and what failed | works today |
| Pauses all of it, or writes a ticket, from the command menu on any page | works today |
| Shows what differs from the shipped settings, with a way back for each | works today |
| Saves its settings and texts as files, and reads them in after showing what would change | works today |
| Keeps a copy of its settings beside the clones, which a new factory there can take over when the old one was deleted | works today |
| Asks which text to keep when an update brings a new one for a loop where you have your own | works today |
| Follows its settings and texts in a git repository: asks once an hour about what is new, and proposes yours back | works today |
| Has a model, how hard it thinks and a time limit of its own for each step | works today |
| Tries this whole list by itself after an update | target |
