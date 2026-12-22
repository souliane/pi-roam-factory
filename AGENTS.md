# For agents working on this repository

It holds Factory, a plugin for Pi Roam, and the plugins beside it. What is useful without Factory is a plugin of its
own, works with Factory switched off, and knows nothing of it. Pi Roam itself is another project: it is needed to run
and test them, and nothing of it belongs in here.

[`CONTRIBUTING.md`](CONTRIBUTING.md) has the rules, the set-up and the commands; read it first. For a plugin, read
[`docs/plugins.md`](docs/plugins.md) and the plugin's own README too.

- Rules about GitHub, reviews and merging go into `plugins/factory/engine/`, never into its pages or its store. A step
  that isn't in the table in `engine/flow.ts` can't happen.
- A plugin imports only from `@earendil-works/pi-roam/v1*`. Its docs are in the installed package, `docs/recipes.md`
  first.
- Node 26.15.1 or newer, then `npm ci --ignore-scripts` at the top: Pi Roam comes with it. If a test can't run on your
  machine, say which; don't work around it.
- One test run at a time, and leave no server or browser running.
- Never test against a real GitHub repository or a running Pi Roam.
- Keep comments for what the code can't say. No history in them.
