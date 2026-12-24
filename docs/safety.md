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
  or a ticket's title or a whole text from six words on. A git hook looks for the same in what an agent pushes, but
  lets it use what a ticket or a card's text gives in quotation marks. It is a net, no lock: the same thing in other
  words gets through, and what a chat or a loop of your own writes on GitHub isn't searched. A weakness that a review
  finds is told to you alone.
- **Try for ever, or twice at once.** After two tries, or three rounds of repair, work steps aside. It is tried again
  twice by itself, hours apart, and then a card asks.

A ticket counts as yours, and no card asks about it: its text is the task itself. That holds too when an agent in one of
your own sessions wrote it, which it may when you may write tickets. Such a session isn't held in by the factory, so
take care what it reads before you have it write one.

The factory's own sessions can write no tickets. They get a short list of tools. None of them reaches your other
sessions, your connected systems or the settings of Pi Roam, and your private instructions stay out.

## What this doesn't cover

The factory marks the texts it hands over as something to read, not to obey, and tells the agents not to open comments
and issues by strangers. A git hook refuses a push to any branch but the session's own, one that overwrites commits, and
one with a secret in it. All that helps against mistakes and is no lock: an agent set on it can get round the hook, open
any page, and reach what its user can reach. What holds is the user of its own, and a protected branch as far as the
sign-in can't lift its protection.

The same goes for [chats in the factory's project](work.md#chats-beside-it). They have no tool that changes code, which
keeps a chat from quickly doing it itself; that is no lock against somebody who means harm. While the factory's part on
the server doesn't answer, a chat it knows stays closed, but a new one can change code.

[A message to your phone](../plugins/phone/README.md) says only how many things wait for you and how much news there
is. Still, whoever runs the ntfy server sees that, when, and the address of your Pi in the link. Where that server lets
anybody in, so does everyone who knows your topic.

[A set of skills](settings.md#skills) is text your agents follow, so take only sets you trust. Whoever changes its
repository later reaches your agents only once you take the newer commit. Agents that work on a public repository read
your private sets, too, and nothing searches their pull requests for words from them: use a factory of its own for
public work then. At least write the names of such sets, and of skills whose names tell something, into **Private
words**.

A way around one of the promises on this page is a weakness: [report it privately](../SECURITY.md).

## What nobody has tried yet

Tests hold all of this, but they play GitHub and the model. So watch it the first times:

- **Work that steps aside:** that it is tried again by itself hours later, or once the default branch has moved on, and
  one card for several such pieces.
- **A pull request that GitHub brings up to date** before an agent starts.
- **Your own words on a card:** on each kind of card, and while an agent works on the same pull request.
- **How many agents work at once,** now that no setting says it: on a machine that fills up, and on a small one.
- **Finished sessions that leave the list of chats,** over days, with one of them open in several pages.
- **People without write access, for want of a second GitHub account:** their issues, pull requests and comments, a text
  that they change again and again, somebody who loses write access while an agent works, and whether the tool of a loop
  leaves their texts out.
- **A branch where a rule demands somebody else's approval.**
- **In a public repository:** the card before an update by Dependabot.
- **The look at a changed page:** a hole, a crowded place and text that is too pale have come up. Something cut off, or
  out of the keyboard's reach, hasn't yet.
- **The second look at files you marked:** it has run a few times and found one real mistake. The card for a change of the
  list itself wasn't tried.
- **Checks on GitHub:** one that turns red while a review or a repair goes on, a workflow of several jobs, one that waits
  for a person's release, a repository where no workflow runs the tests, and little left of what GitHub allows in an hour.
- **A name of several words** in your private words.
- **Several very large projects in one factory:** GitHub may refuse the one small question that asks for news of all of
  them. Then Factory looks every fifteen minutes.
- **The phone, over whole days:** how few messages it really sends to somebody who comes and goes.
- **What asks before a merge:** a moved workflow and a link inside `.factory` did. A moved hook, moved settings of a
  check, and a link in the place of a whole folder weren't tried.
- **Smaller things:** "Do this first" and "On hold" for a whole ticket, a card with more to say than fits on it, a setup
  that fails among what waits for you, and the sample in Dictation's settings.

Sets of skills were tried with a real agent in two small repositories: it had read what was required before it worked,
and followed it. When one that a step always reads was missing, only that work waited, and the page said which.
