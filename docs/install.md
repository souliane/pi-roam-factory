# Install

## What you need

- **[Pi Roam](https://pi.dev/roam) 1.11.0**, running, with a model provider signed in. The agents use your allowance or
  your money there. A newer version can break something here; an older one wasn't tried with this version.
- **A machine** its agents work on, Linux or macOS, with git and what your tests need, such as Python, Node or a
  database. It can be the one Pi Roam runs on, but [a user of its own](safety.md#give-it-a-user-of-its-own) is better.
- **The [GitHub CLI](https://cli.github.com)** on that machine, signed in as the user the agents work as:
  `gh auth login`, then `gh auth setup-git` so that git can push. The factory acts on GitHub as that person, and keeps
  no token.
- **One or more GitHub repositories** you may write to, each with a workflow that runs its tests. Any language will do.
  [What helps the agents there](your-repository.md).

## Install the plugin

In a terminal on the machine Pi Roam runs on:

```sh
pi-roam plugin install git:github.com/souliane/pi-roam-factory@v0.0.1
```

It shows what it found and asks first. Or press **Add plugin** on the Plugins page, and paste the part from `git:` on.

The [other plugins of this repository](plugins.md) come with it. Factory needs Inbox, whose cards its agents ask you
with. Dictation stays out of sight until you have a [speech server](../plugins/dictate/README.md#what-it-needs).

## Make a factory

1. Open the app Factory. A new Pi opens with "Welcome": there, press Ctrl K (⌘K on a Mac), type "switch app", choose
   **Switch app…**, then **Factory**. Or put `?app=souliane.factory.app` after your Pi's address, for example
   <http://127.0.0.1:8799/?app=souliane.factory.app>.
2. Press **Make a factory**.
3. Choose the machine and one folder for the clones. What isn't cloned there yet is cloned when work begins.
4. Name your repositories, one or more, as on GitHub: `acme/shop`.
5. Choose the model the agents think with. If your Pi has a default model for new sessions, that one is taken and you
   aren't asked. You can choose another one later in the settings.
6. Choose **Off** for now.

It checks at once whether it can use each repository, makes its label there, and says what only you can put right, such as
a missing right to write or a default branch that isn't protected.

An owner can have Pi open with Factory from now on: the line for it stands near the end of the factory's **Settings**.

[The first ten minutes](first-ten-minutes.md) come next.

## Update

A version is a tag, and stays what it is. To take another one, remove the source on the Plugins page and install the new
tag; what the plugin stored stays. Before that, [save your settings as files](settings.md#as-files) and switch the
factory **Off**. An update can ask for a restart of Pi Roam.
