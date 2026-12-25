# What is planned

None of this is there yet, and none of it has a date. It is what we want to build next.

- **A sign-in of the factory's own.** As a GitHub App it reaches only the repositories you choose, and its pull requests
  aren't yours, so you can approve them where a rule asks for it. Today it acts with the sign-in of the user its agents
  work as.
- **Hearing from GitHub.** Today the factory asks GitHub several times a minute whether anything is new. With GitHub's
  events it wouldn't have to ask.
- **Hearing a comment while an agent answers the one before.** Today a second comment in the same thread, written while
  an agent works on the first, starts no repair of its own, since the agent's answer then stands below it. The next
  review reads it, and nothing is merged while that thread is open.
- **Settings in a repository, more simply.** Your settings as files in a repository of yours, changed by pull request,
  with one question for all that is new there.
- **Beginning without a prepared machine.** Today you bring a machine with git, the GitHub CLI and what your tests need,
  and make a user on it.
- **Deploying after a merge.** One command that an admin puts on the server, never a file of the repository, run by the
  factory and never by an agent, with a card when it fails.
- **Ending what an agent left running, on a Mac too.** Today that works on Linux only.
- **Trying itself after an update.** Factory goes through all it can do, in a repository made for it, and says what fails.

What it does today, line by line, is in [what it does](what-it-does.md).
