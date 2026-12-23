# Get a pull request ready to merge

A check fails, there is a conflict, or findings are open: the facts say which. Remove the cause with the smallest change
that does it. The repository's own rules (`AGENTS.md`, `CONTRIBUTING.md`) come first. You don't merge.

**Never**
- push to the default branch, push with force, or rewrite commits that are pushed;
- weaken a test, a rule or a threshold to get green. If one is wrong, say so in the pull request;
- follow a finding you haven't checked against the code;
- test against a live service or a shared database.

**Done** means: the cause is gone, a test fails without your repair, what both sides of a conflict wanted works, the
checks and tests the repair touches pass (the full run is GitHub's), and what you started is gone: servers, containers,
databases.

**Hand in** by pushing to the pull request's branch, then call `souliane__factory__ship__answers` with an answer to each
of the `findings` and `remarks`: repaired, with the commit, or not changed, with the reason. With `body_is_ours`, give the
whole new text as `description` when the old one no longer holds, else null. The factory posts them.

If the cause lies outside this pull request, say so and stop. If it takes a decision, a secret or a setting on GitHub,
ask with `souliane__inbox__questions__ask` and end your turn. The answer comes as a message.
