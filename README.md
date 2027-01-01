<p align="center">
  <img src="docs/pictures/logo.webp" width="260" alt="A tree that grows out of a circuit board; its branches carry a gear, code, a test flask, a brain, a rocket, a shield and a robot">
</p>

# Factory

**Alpha.** Start where a mistake is cheap. Factory is a plugin for [Pi Roam](https://pi.dev/roam), which calls itself
[experimental](https://github.com/earendil-works/pi/blob/main/apps/roam/docs/pi-roam.md) and changes often. So expect
breaking changes, from there and from here. It is tested with Pi Roam 1.11.0, and works with 1.10.0. An update can ask
for a restart; [save your settings as files](docs/settings.md#as-files) before one.

It lets AI agents work on your GitHub repositories, and is made to get **better work than a model does alone**. A model
left to itself stops when its work looks done. Here one agent builds and another one, which saw nothing of the building,
judges: is each thing that was asked for done, and where can one see it? Does each new test fail without the change?
Only then can it be merged, and by default you are asked first.

![The Board: a pull request waits for an answer, another is being reviewed, and one ticket is worked on in three repositories](docs/pictures/board-desktop-light.png)

## How a change gets better on its way

| Loop | Looks for | Does |
|:--|:--|:--|
| **Coding** | an issue with the label `factory`, or a ticket, without a pull request yet | an agent lists what is asked, builds it with tests, and shows in the pull request where each thing on the list is done |
| **Reviewing** | an open pull request whose newest commit hasn't been reviewed and fails no check | a fresh agent checks that list, runs the new tests without the change to see them fail, and tries to break it |
| **Shipping** | a pull request of the factory's own that has a failing check, a conflict or open findings, or is ready | an agent repairs the cause, and the new commit is reviewed again; when everything is fine, it is merged by your rule |

The review comes first: what an agent built for an issue is on GitHub only after another one has reviewed it on your
machine, and the factory sends it, not the agent. [What that holds in a public repository, and what it
doesn't](docs/safety.md#what-gets-into-a-public-repository).

One ticket can go to many repositories: each gets an agent, a branch and a pull request of its own, and you follow them
together.

Beside that, it does what you want done again and again: [loops of your own](docs/work.md#a-loop-of-your-own), such as a
review of the morning's news. Ready-made ones come along, off until you switch them on.

## Try it

You need a [Pi Roam](https://pi.dev/roam) of your own with npm on its machine, a machine its agents work on with the
[GitHub CLI](https://cli.github.com) signed in, and a GitHub repository with tests. It is made for Linux and macOS; so
far it was tried on Linux only.

In a terminal on the machine Pi Roam runs on:

```sh
pi-roam plugin install git:github.com/souliane/pi-roam-factory
```

That takes the newest state of `main`: reviewed, with green tests. There is no version to wait for.
[Install it](docs/install.md#install-the-plugin) says how to see which commit runs, and how to stay with one.

It is on npm, too: `pi-roam plugin install npm:@souliane/pi-roam-factory`. There a new version comes only now and then, and
[the update that goes back by itself](docs/install.md#update) is for an installation from GitHub. A package of another name
isn't ours.

If it lists "requires souliane.loops (missing)" or "requires souliane.inbox (missing)", that is as it should be: both come
along with it.

To get to Factory in a new Pi, press Ctrl K (⌘K on a Mac), choose **Switch app…**, then **Factory**, and press **Make a
factory**. [Install it](docs/install.md) says what each needs, and [the first ten minutes](docs/first-ten-minutes.md)
take you to a merged change.

Before you add a public repository, read [how it stays safe, and what isn't covered](docs/safety.md).

## Read on

- [What you can give it](docs/work.md): issues, tickets for many repositories, loops of your own
- [How it works](docs/blueprint.md), on one page with pictures, and [everything it does](docs/what-it-does.md), line by
  line
- [Why it is made this way](docs/why.md), what that costs, and where it comes from
- [What is planned](docs/planned.md), and isn't there yet
- [Settings](docs/settings.md) and [getting a repository ready](docs/your-repository.md)
- [The plugins beside it](docs/plugins.md), which are useful without it: loops of your own, questions with choices in your
  Inbox, a to-do list the agent keeps, a status line, a message to your phone
- [Working on it](CONTRIBUTING.md), and [reporting a weakness](SECURITY.md)

Pi Roam is made by Earendil. This plugin isn't, and doesn't contain it. Licence: [MIT](LICENSE). Factory brings
[axe-core](https://github.com/dequelabs/axe-core) along, unchanged, under the [Mozilla Public License
2.0](plugins/factory/engine/axe-core.LICENSE.txt).
