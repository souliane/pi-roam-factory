# To-do list

`souliane.todo`: a list in a session or a place that the agent who hands out the work keeps, and that people see beside
the chat, change and add to. It is stored, not remembered: it stays through a compaction, a handoff and a restart.

## For people

- The agent makes the list with its first item, or you add one with **+ New**. In a session, a button below the message
  field says what waits for you, or how much is to do, and opens the list beside the chat.
- First comes what waits for you, then what is at work, what is next, and what waits for something else. What is done is
  folded below, and goes with the first change after a week.
- Tick something off, add a line, or press an item to change, move or remove it. Whoever may write in the place may do
  that; everybody else there sees the list.

## For agents

`souliane__todo__list` (behind code mode). Without `list` the tools take the nearest list.

- `add({ items: [{ text, state?, who?, waitsFor?, doneWhen?, links? }] })` makes the list when there is none, answers the
  numbers, and links each item to the message being answered. The main agent's.
- `change({ changes: [{ item, … }] })`: all or nothing. The main agent's.
- `done({ items: [{ item, proof }] })`: what shows that it is done has to be said. The main agent's.
- `read({ done? })`: the list in its order.
- `report({ item, state, waitsFor?, proof? })`: a subagent says how an item goes that is with it (`who` is its name).

`state` is `open`, `working`, `waits`, `asks` (waits for a person) or `done`. The main agent finds what isn't done in
every request, at most 30 short lines, what is under way first; a subagent finds its own items.
