# Install

## What you need

- **[Pi Roam](https://pi.dev/roam) 1.10.0 or 1.11.0**, running, with a model provider signed in. The command that
  installs it stands at the top of that page. The agents use your allowance or your money there. A newer version can
  break something here.
- **npm** on the machine Pi Roam runs on: `npm --version` shows it. It comes with [Node.js](https://nodejs.org), not
  with Pi Roam's installer; that of Node.js 22 was enough where it was tried. Without it the install below ends with
  "installing its dependencies failed".
- **A machine** its agents work on, Linux or macOS, with git 2.31 or newer and what your tests need, such as Python,
  Node or a database. The agents can read and change there all that their user can. It can be the one Pi Roam runs on,
  but [a user of its own](safety.md#give-it-a-user-of-its-own) is better. **Nobody has tried it on a Mac yet.** It is
  made for both, but was tried on Linux only; if you try it there, please
  [say how it went](https://github.com/souliane/pi-roam-factory/issues).
- **The [GitHub CLI](https://cli.github.com)** on that machine, signed in as the user the agents work as:
  `gh auth login`, then `gh auth setup-git` so that git can push. Take it from that page, since your system's package
  may be too old: the one of Ubuntu 24.04 (2.45) couldn't read a sign-in that a newer one had made. The factory acts on
  GitHub as that person, and keeps no token.
- **[gitleaks](https://github.com/gitleaks/gitleaks/releases) 8.19 or newer** on that machine, if you can; your system's
  package may be too old here, too. It looks for secrets before each push; without it only the best-known ones are
  found, and a warning says so.
- **A browser** on that machine, if your changes have pages to look at: the one your repository's tests bring, a Chrome
  or Chromium that a terminal finds, or Playwright's own. Without one a review shows no pictures, and says so.
- **One or more GitHub repositories** you may write to, each with a workflow that runs its tests. Any language will do.
  [What helps the agents there](your-repository.md).

## Install the plugin

In a terminal on the machine Pi Roam runs on:

```sh
pi-roam plugin install git:github.com/souliane/pi-roam-factory
```

It shows what it found and asks first; without a terminal to ask in, it needs `--yes` at the end. After that it can work
for some minutes without a word. If it lists "requires souliane.loops (missing)" or "requires souliane.inbox (missing)",
that is as it should be: both come along with it. Or press **Add plugin** on the Plugins page, and paste the part from
`git:` on.

Take it from GitHub only: it isn't on npm, and a package with its name there isn't ours.

The line above takes the newest state of `main`, and so does each update you ask for; nothing updates by itself. That
state was reviewed and has passed its checks. There is no version to wait for: a new number comes only now and then, for
something big.

**Which commit runs** stands on the Plugins page, in each plugin's view under "Source", by its first characters, such as
`11c6656`. In a terminal `pi-roam plugin sources` says it. The number on the Plugins page stays the same from one commit
to the next.

**To stay with one commit,** put `@` and its whole hash of 40 characters behind the address; GitHub lists them
[here](https://github.com/souliane/pi-roam-factory/commits/main). A tag from the
[releases](https://github.com/souliane/pi-roam-factory/releases) works as well. Repairs come only with a newer one.

The [other plugins of this repository](plugins.md) come with it. Factory needs two of them: Inbox, whose cards its
agents ask you with, and Loops. The status line stands in the title bar of every page, and the to-do list below the
message field of a session, once an agent or you made one. [Your phone](../plugins/phone/README.md) hears of what waits
for you once an ntfy server is chosen.

## Make a factory

1. Open the link that `pi-roam` prints in the terminal: it signs you in.
2. Open the app Factory. A new Pi opens with "Welcome": there, press Ctrl K (⌘K on a Mac), type "switch app", choose
   **Switch app…**, then **Factory**. Or put `?app=souliane.factory.app` after your Pi's address, for example
   <http://127.0.0.1:8799/?app=souliane.factory.app>.
3. Press **Make a factory**.
4. Choose the machine and one folder for the clones. It needn't be there yet: type `~/factory` into the empty field and
   choose **Create ~/factory**. After **Browse…** the field begins with `~/` already. What isn't cloned there yet is
   cloned when work begins.
5. Name your repositories, one or more, as on GitHub: `acme/shop`.
6. Choose the model the agents think with. If your Pi has a default model for new sessions, that one is taken and you
   aren't asked. You can choose another one later in the settings.
7. **Working** is chosen already. It builds the issues with the label `factory` and asks you before each merge. It also
   reviews every open pull request of people who may write to these repositories, with or without the label, once it is
   no draft, and posts the review on GitHub. That begins as soon as the factory is made. If you don't want that yet,
   choose **Off**.

It checks at once whether it can use each repository, makes its label there, and says what only you can put right, such as
a missing right to write or a default branch that isn't protected.

An owner can have Pi open with Factory from now on: the line for it stands near the end of the factory's **Settings**.

[The first ten minutes](first-ten-minutes.md) come next.

## Update

Before an update, [save your settings as files](settings.md#as-files), switch the factory **Off**, and wait until no
chat is at work.

Then take the newest state, and restart Pi Roam. Afterwards reload every page of Factory that is still open once.

```sh
pi-roam plugin update git:github.com/souliane/pi-roam-factory
pi-roam restart
```

**What is new** stands on the Plugins page, in each plugin's view under "What's new": all since an earlier number, so
some of it you may have already. The newest changes aren't there: they are written in when a version is made. Exactly
what came since your commit shows GitHub: put it in place of `11c6656` in
<https://github.com/souliane/pi-roam-factory/compare/11c6656...main>. What you would notice stands there in the commits'
messages, under "Changelog".

If you installed a certain commit or tag, it stays that one: remove the source on the Plugins page and install the
other. What the plugin stored stays either way.

An older state of Factory can't always open what a newer one stored. If you want to be able to go back, stop Pi Roam
before the update (`pi-roam stop`) and copy its data folder, which `pi-roam paths` names. What was written after the
update is lost when you go back.
