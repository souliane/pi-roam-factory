# What is planned

None of this is there yet, and none of it has a date. It is what we want to build next.

- **A sign-in of the factory's own.** As a GitHub App it reaches only the repositories you choose, and its pull requests
  aren't yours, so you can approve them where a rule asks for it. Today it acts with the sign-in of the user its agents
  work as.
- **Hearing from GitHub.** Today the factory looks at intervals. With GitHub's events it starts at once when something
  changes, and looks less often the rest of the time.
- **Beginning without a prepared machine.** Today you bring a machine with git, the GitHub CLI and what your tests need,
  and make a user on it.
- **Deploying after a merge.** A script that your repository brings along, switched on for each repository, run by the
  factory and never by an agent, with a card when it fails.
- **Learning in each repository.** When reviews find the same kind of mistake again, the factory proposes a line for
  that repository's `AGENTS.md` in a pull request, and you decide.
- **A message to your phone** when something waits for you: only that it does and a link, nothing of what it is about.

What it does today, line by line, is in [what it does](what-it-does.md).
