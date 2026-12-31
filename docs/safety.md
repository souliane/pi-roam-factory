# How it stays safe

Agents do what they read more often than anybody likes, and on GitHub anybody can write. So a part of this is held by
code, and a part has to be held by you.

## Give it a user of its own

The agents work as a user of a machine, and can do whatever that user can: read its files, use its sign-ins, reach its
network. No instruction changes that. So, before you add a public repository:

1. On a Linux server with systemd and nftables, read [`scripts/make-user.sh`](../scripts/make-user.sh) in a checkout of
   this repository, then run it once with the public SSH key of the user that runs Pi Roam:

   ```sh
   sudo scripts/make-user.sh "ssh-ed25519 AAAA… pi"
   ```

   It makes a user `factory` that can't become root, takes at most half of the memory, and reaches the internet and its
   own test servers over TCP, but no other service of that server and nothing in the private network. It ends by saying how to
   undo all of it. Elsewhere, make a user without `sudo` by hand, or take a machine of its own.
2. Add that server to Pi Roam as an SSH host with this user.
3. As that user, sign in to GitHub: `gh auth login`, then `gh auth setup-git`. For a public repository, best with a
   GitHub account of its own that is invited to the factory's repositories only, with the right to write. We haven't
   tried the factory with such an account yet.
4. Choose that machine in the factory's settings. The check of each repository then tries what the agents must not be
   able to do, and warns you of what it could.

The script was tried by itself. Nobody has gone the whole way yet, from these four steps to a merged change, so [tell
us](https://github.com/souliane/pi-roam-factory/issues) where you get stuck.

The user keeps the agents out of what other users of the machine keep to themselves. Only the account keeps them out of
the rest of your GitHub: with your own sign-in they can reach every repository that you can, and change its settings
where you can.

A sign-in for git that you set up in a clone yourself stays as it is; the factory renews only the one it wrote there.

[Loops of your own](work.md#a-loop-of-your-own) need the user just as much. Such a loop reads what strangers write on
the web without asking you first, and its session has a shell. If it works as the user that runs Pi, its line says so.
In a private repository it also opens issues that count as yours, by [a rule in words that is no
lock](../plugins/loops/README.md#what-it-can-reach).

## What gets into a public repository

What was on GitHub once stays public, also when it is taken back. So in a public repository the factory's own work is
reviewed on your machine before any of it is there:

1. An agent builds, commits and hands in. In its folder nobody is signed in to GitHub, and a push from there leads
   nowhere.
2. The factory makes one commit of it. The agent's own messages, and what it added and took out again, stay on the
   machine.
3. A program looks through that commit, the title and the text for secrets, your private words, passages of a ticket or
   of what you wrote on a card, and for what the machine knows of you: the names of your private repositories, of the
   clones beside this one and of your projects in Pi, its own name, its home folders, its addresses and your e-mail
   address. It looks where Pi Roam runs, so the machine where the agents work never gets that list. What it finds goes
   back to an agent.
4. Another agent reviews exactly this. It also has to say what a stranger would learn from it: about you, from an
   example that isn't made up, of a weakness that is still open, and what it couldn't read. Whatever it names is
   repaired first, here too, or the work steps aside and in the end asks you.
5. The program looks once more, and the factory sends what was reviewed, nothing else. If a letter of it changed since,
   it is reviewed again instead.

A change of anything in `.github/` asks you before it is sent, since GitHub acts on that by itself; only the button on
that card sends it. Words there are what to change first. Of a review GitHub gets one sentence, also at a pull request
by somebody else. What was found, a weakness too, stands on the Board alone: **More** on its line, then **Steps**. Only
those see it there who may answer the factory's cards, and no chat's agent is told of it. So tell a contributor yourself
what to change.

The agents there get less, too: no skills from a set that isn't public, and nothing you wrote in Pi for the factory's
own place. That holds for the agent that [answers another one's question](what-it-does.md#its-agents-questions) as well.
Your own text for a step still counts, so keep private things out of it. If an `AGENTS.md` or a folder with skills lies
above the clones, no agent starts, and the Board names the file.

**It holds against mistakes and is no lock.** An agent runs as the user who is signed in, and one that is set on it
finds that sign-in and a way to push. A user of its own keeps your home folder away from it, not the sign-in. [A sign-in
of the factory's own](planned.md) is planned for that.

And the program is a net. A name that is an ordinary word, such as a project called "Garden", can't be refused, since it
may just be that word: the reviewer is told to look at it. What the public repository says already isn't refused, nor an
address that every home network has. The same thing in other words gets through where the reviewer overlooks it. What
you write in an issue, and what a chat or a loop of your own writes on GitHub, nobody looks through.

## New packages

A package is somebody else's code that runs with everything your agents may do. So a change that may bring one [asks you
before the merge](settings.md#what-always-asks), and no agent says yes in your place. An update by Dependabot asks before
any agent touches it, in a private repository as in a public one. GitHub's checks run its packages all the same, as soon
as Dependabot opens its pull request.

This helps you against an agent that takes a package in good faith. It is no lock against somebody who means harm: that
is up to the review, which reads the change. Not seen are:

- a package in a repository that has no lock file, unless it is a new line in a `requirements` file;
- a command in a script that fetches something, such as `npx left-pad`;
- a name that was there already, with another address;
- a lock file that is written in another way than its tool writes it;
- a new `repo:` in `.pre-commit-config.yaml`, which counts as a setting of the checks;
- a package that an agent's repair adds to an update by Dependabot: your yes to the update holds for the repair.

## What the factory never does by itself

- **Merge without everything in place:** checks green, exactly this commit passed by a session that wrote none of it, no
  finding open. And [some changes always ask you](settings.md#what-always-asks), whatever you chose.
- **Hand a stranger's work to an agent.** For an issue or a pull request by someone who can't write to the repository, a
  card asks first. Your yes holds for what you were shown; a changed text or a new commit asks again. Of a long text the
  agent gets as much as the card showed, 3,000 characters.
- **Run or merge a stranger's change.** Its reviewer has two tools, one to look and one to report, and no shell. The
  change passes only when all of it was shown; a file that is no text, such as a picture, is left to a person.
- **Believe an agent about GitHub.** After each run it reads GitHub again, and goes by what is there. What it can't read
  is shown as an error, never as "nothing to do".
- **Say in public what is private.** Pull requests, reviews and answers are posted by code, which first looks for
  secrets, your private words, what a ticket says and what you wrote on a card: more than seven of its words in a row,
  or a ticket's title or a whole text from six words on. In a private repository, where agents push their repairs
  themselves, a git hook looks for secrets and such passages, but lets an agent use what a ticket or a card's text gives
  in quotation marks. For a public one there is [more](#what-gets-into-a-public-repository), and the list of your
  private words never gets to the machine where its agents work. In a public repository the factory posts no weakness
  that a review finds. Its repair is public once it is sent, and who reads it closely can tell, so release it soon. In a
  private one a weakness stands on the pull request like any other finding, since whoever reads there can read the code,
  too, but never that a key got out. If you make such a repository public one day, all this gets public with it.
- **Try for ever, or twice at once.** After two tries, or after five repairs in a row that no review let pass, work
  steps aside. It is tried again twice by itself, hours apart, then once by a fresh agent that looks for another way, and
  then a card asks. A new comment of yours on a line
  gets a repair at once, [but for one gap](planned.md). After six repairs in all the card comes in any case, whoever
  writes or pushes on GitHub meanwhile. Only where nothing but a conflict is to be repaired, the six don't count: such
  repairs have a limit of their own, ten, and then work steps aside, too. Your answer to a card begins both counts anew,
  and so does a chat that you ask to try again.

A ticket counts as yours, and no card asks about it: its text is the task itself. That holds too when an agent in one of
your own sessions wrote it, which it may when you may write tickets. Such a session isn't held in by the factory, so
take care what it reads before you have it write one.

The factory's own sessions can write no tickets. They get a short list of tools. None of them reaches your other
sessions, your connected systems or the settings of Pi Roam, and your private instructions stay out.

## What this doesn't cover

The factory marks the texts it hands over as something to read, not to obey, and tells the agents not to open comments
and issues by strangers. Where agents push themselves, a git hook refuses a push to any branch but the session's own,
one that overwrites commits, and one with a secret in it. All that helps against mistakes and is no lock: an agent set
on it can get round it, open any page, and reach what its user can reach. What holds is the user of its own, and a
protected branch as far as the sign-in can't lift its protection.

An agent's commands get [a part of the processors](settings.md#how-the-machine-is-shared), at the lowest priority. That
spares your machine and is no lock: an agent can give itself all processors again. Memory isn't divided that way.

The same goes for [chats in the factory's project](work.md#chats-beside-it). Neither they nor their helpers have a tool
that changes code, which keeps a chat from quickly doing it itself; that is no lock against somebody who means harm.
While the factory's part on the server doesn't answer, a chat stays closed only as long as Pi keeps it awake. A new one,
one you left alone for some minutes and one after a restart of Pi can change code after five seconds.

A chat can ask for more for the factory's agents, such as merging by itself, one more repository or another machine:
only your press on the card makes it. The card's words are the program's, never the agent's, and no tool of an agent
answers it. A chat can't bring a public and a private repository together in one factory; that you do in its settings.
What a chat can do without you is less: switch a loop off, and on again within a day if it was that chat; and have each
merge asked about again. So words that a chat read somewhere can stop your factory. After a day a card says so.

Whoever is an Editor of the factory's place gets its cards and can answer them, such as “Merge?”, also without the right
to change the factory. So give that role only to people whom you would let merge. What a chat asks for goes to the person
who asked, and to nobody else.

[A message to your phone](../plugins/phone/README.md) says only how many things wait for you and how much news there
is. Still, whoever runs the ntfy server sees that, when, and the address of your Pi in the link. Where that server lets
anybody in, so does everyone who knows your topic.

In a pull request to the default branch, by somebody who may write there, a file that the default branch has in just
this form counts as no change of it when the factory looks for weaker checks and for files you marked: what another one
brought and was merged meanwhile isn't counted once more. That is read against the default branch of that moment. If you
take a weakening back there between the review and the merge, the pull request brings it in once more, and nothing asks
you. One that has to be brought up to date first gets a new review; one that is merged as it is doesn't.

A second agent may say that a test which goes isn't lost, since your issue or ticket orders that what it tested goes or
changes. What holds that: the program finds the sentence it quotes, a whole one of four words or more, in your ticket or
in an issue that the pull request closes; never in the pull request's own title or text, nor in an issue that has a title
alone, or that a loop or somebody without write access wrote. What doesn't: that the test was about that sentence, the
second agent alone says.
And the loop [Tidy issues](work.md#a-loop-of-your-own) may write into an issue of yours what only a newer, double one
said. Such words count as yours then, since GitHub shows the same account for both; the newer issue is closed with a
comment that names the older one.

[A set of skills](settings.md#skills) is text your agents follow, so take only sets you trust. Whoever changes its
repository later reaches your agents only once you take the newer commit. Agents read the set in its folder, one for all
repositories: it is read-only, and held against its commit before each start and fetched anew where anything differs.
Agents work as the same user, so that is no lock.

A way around one of the promises on this page is a weakness: [report it privately](../SECURITY.md).

## What nobody has tried yet

Tests hold all of this, but they play GitHub and the model. So watch it the first times:

- **Work that steps aside:** that it is tried again by itself hours later, or once the default branch has moved on, and
  one card for several such pieces.
- **A pull request that GitHub brings up to date** before an agent starts, or before its merge.
- **Your own words on a card:** on each kind of card, and while an agent works on the same pull request.
- **How many agents work at once,** now that no setting says it: on a machine that fills up, and on a small one.
- **Finished sessions that leave the list of chats,** over days, with one of them open in several pages.
- **People without write access, for want of a second GitHub account:** their issues, pull requests and comments, a text
  that they change again and again, somebody who loses write access while an agent works, and whether the tool of a loop
  leaves their texts out.
- **A branch where a rule demands somebody else's approval.**
- **A truly public repository.** The way of its work was rehearsed with real agents and made-up private names, in a
  private repository that Factory took for a public one, and none of the planted names got out. In a public one itself
  nobody has worked that way yet, nor on a stranger's pull request there.
- **Some of the names Factory finds by itself.** A project's name and that of a private repository, in no list, were
  held back when they were planted into the work of real agents. That it keeps out the machine's own name, its home
  folders and addresses, and your e-mail address, tests alone hold.
- **What only the reviewer can notice before work gets public:** it caught all three things that were planted for it and
  stood in no list, customers that looked real among them. That says that it can, not that it always does.
- **The cards before an update by Dependabot and for a new package.**
- **The look at a changed page:** a hole, a crowded place and text that is too pale have come up. Something cut off, or
  out of the keyboard's reach, hasn't yet.
- **The second look at files you marked:** it has run a few times and found one real mistake. The card for a change of the
  list itself wasn't tried.
- **Files that a repository always asks about,** with `ask` in that list.
- **An agent that answers another one's question in your place:** where the one that asks names its question wrongly,
  and a second try when the model fails. Plain questions were answered, also with Pi stopped in between.
- **The same agent on what the product does:** whether it says that a text settles a question only where it does. The
  program finds the words; that they answer the question is for the review to see.
- **A review that says a comment of yours is met:** when somebody edits that comment while the review runs. Conditions,
  half of a wish and an ironic remark were left open when it was tried.
- **Finished work that goes out together:** more than three pieces at once, a ticket among them, a pull request that
  got no further for six hours and lets the others pass, and one that a person leaves waiting for days.
- **The last try by a fresh agent,** where a piece of work is still being built. With repairs it has run.
- **A second agent that says in your place whether less is checked:** it was tried in one evening, on thirteen planted
  changes. None that loosened something was merged that way. Its quoting your task for a test that goes hasn't run in a
  factory yet.
- **Checks on GitHub:** one that turns red while a review or a repair goes on, a workflow of several jobs, one that waits
  for a person's release, a repository where no workflow runs the tests, and little left of what GitHub allows in an hour.
- **A model that is away for hours,** or while more than two agents work. With two, for a quarter of an hour, both went
  on by themselves.
- **Several very large projects in one factory:** GitHub may refuse the one small question that asks for news of all of
  them. Then Factory looks every fifteen minutes.
- **The phone, over whole days:** how few messages it really sends to somebody who comes and goes.
- **What asks before a merge:** a moved workflow and a link inside `.factory` did. A moved hook, moved settings of a
  check, and a link in the place of a whole folder weren't tried.
- **Smaller things:** "Do this first" and "On hold" for a whole ticket, a card with more to say than fits on it, and a
  setup that fails among what waits for you.
- **The ready-made loop that tidies issues:** no model has run the text with which it closes and changes issues itself.
  Watch its first run.

Skills that Pi offers were tried with real agents in one repository: with the sentence in the shipped instructions,
those that built and those that reviewed opened the skills for its language and framework. With repairs it wasn't tried,
and the links by which Factory puts its sets there have met tests alone.
