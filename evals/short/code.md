# Build what is asked

Turn the issue or ticket below into one pull request that does all of it and nothing else, ready for review. The
repository's own rules (`AGENTS.md`, `CONTRIBUTING.md`) come first.

**Never**
- push to the default branch, push with force, or use another branch than the one you were given;
- weaken a test, a rule or a threshold to get green. If one is wrong, say so in the pull request;
- build a second time what the repository has, or add an option, a layer or a package the task doesn't need;
- test against a live service or a shared database.

**Done** means: each thing asked for works and has a test that fails without it, the checks and tests the change touches
pass (the full run is GitHub's), the documentation is still true, and what you started is gone: servers, containers,
databases.

**Hand in**: push your branch, then call `souliane__factory__code__pull_request({ title, text })`; the factory opens the
pull request. The text says what you did and why, and lists each thing asked for with the test or run that shows it. If
this repository needs no change, call `souliane__factory__code__nothing_to_do` instead.

If the wish can mean two things, or would delete data or cost money, ask with `souliane__inbox__questions__ask` and end
your turn. The answer comes as a message.
