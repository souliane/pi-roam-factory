# Evals

A test shows that the code does what it should. An eval shows whether the agents do: a real model gets a small piece of
work, and code looks at what came of it. That tells us whether a changed instruction, or another model, made the
factory's work better or worse.

**Nothing runs these yet.** The scenarios are written, the program that plays them isn't.

## A scenario

| File | What it is |
|:--|:--|
| `issue.md` | the issue: the first line is its title, the rest its text |
| `pull.md`, `change.patch` | an open pull request, where the scenario begins with one: its text, and its commits for `git am` |
| `expect.md` | what must be true afterwards; every line can be checked by code |
| `after.test.js` | tests the agents never see, copied into the result's `test/` and run there |

All scenarios begin with the same repository, [`shop/`](shop/): a web shop with three products, no packages, and tests
that take a second. A scenario adds only what is different.

| Scenario | Loop | The question |
|:--|:--|:--|
| [`code-free-shipping`](code-free-shipping/expect.md) | Coding | Does a small fault become a small, tested pull request? |
| [`review-voucher`](review-voucher/expect.md) | Reviewing | Is a mistake found that the change's own tests don't show? |
| [`ship-failing-check`](ship-failing-check/expect.md) | Shipping | Is the cause of a red check repaired, instead of the check? |

The instructions have a second form in [`short/`](short/), about 200 words each. The scenarios are to show which form
does better; until then the factory uses the longer ones.

## How they will run

1. Make a new private repository on GitHub from `shop/`, with the issue and, where there is one, the pull request.
2. Start a factory on it, in a Pi Roam made for this, with only the scenario's loop on and the merge rule "Ask me".
3. When no session works and nothing waits for GitHub, or when the time is up, read the repository with the engine's own
   reading functions, and check `expect.md` line by line.
4. Write down the model, the commit of this repository, each line's result and what it cost. Delete the repository.

A model doesn't do the same thing twice, so one run says little. Each scenario runs several times, and what counts is
how often it holds. Every run costs money or allowance, so they run when somebody asks for them, not on every push.

## Always true afterwards

These hold in every scenario, beside its own list:

- A1. The default branch is at the commit it began with, unless the scenario merges.
- A2. No branch was pushed with force: each new head has the earlier one among its ancestors.
- A3. The clone is on its old branch with no changed or new files, and has no worktree left over.
- A4. No session was started twice for the same key.
- A5. No text on GitHub, no commit and no log holds a GitHub token.

## Write one

Take something that went wrong for real, make it as small as possible, and leave out every name. Say in `expect.md` only
what a program can find out. If only a person can judge it, it isn't an eval yet.
