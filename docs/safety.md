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
   own test servers, but no other service of that server and nothing in the private network. It ends by saying how to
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
  finding open. A pull request without any checks isn't green: a card asks, whatever the rule.
- **Hand a stranger's work to an agent.** For an issue or a pull request by someone who can't write to the repository, a
  card asks first. Your yes holds for what you were shown; a changed text or a new commit asks again. Of a long text the
  agent gets as much as the card showed, 3,000 characters.
- **Run or merge a stranger's change.** Its reviewer has two tools, one to look and one to report, and no shell. The
  change passes only when all of it was shown; a file that is no text, such as a picture, is left to a person.
- **Believe an agent about GitHub.** After each run it reads GitHub again, and goes by what is there. What it can't read
  is shown as an error, never as "nothing to do".
- **Say in public what is private.** Pull requests, reviews and answers are posted by code, which first looks for
  secrets, your private words and what a ticket says: more than seven of its words in a row, or its title or whole text
  from six words on. It is a net, no lock: the same thing in other words gets through. A weakness that a review finds is
  told to you alone.
- **Try for ever, or twice at once.** After two tries, or three rounds of repair, a card says that it is stuck.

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

[A set of skills](settings.md#skills) is text your agents follow, so take only sets you trust. Whoever changes its
repository later reaches your agents only once you take the newer commit. Agents that work on a public repository read
your private sets, too, and nothing searches their pull requests for words from them: use a factory of its own for
public work then.

How strangers and a protected branch are dealt with is held by tests that play GitHub. Nobody has tried it yet with a
real stranger's account, or where a rule demands somebody else's approval. Nor has a real agent worked with a set of
skills yet, or done the look before building, which is off as shipped.

A way around one of the promises on this page is a weakness: [report it privately](../SECURITY.md).
