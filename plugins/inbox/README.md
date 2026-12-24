# Ask with choices

`souliane.inbox`: one Pi Roam plugin that makes the Inbox the agents' one way to ask a person a question, with a card
that always has a text box beside its radio buttons, and that closes by itself when the person answers in the chat or the
question became needless.

## What it does

- **A question card** (`souliane.inbox.choice`): the `choices` as radio buttons, and always a text box for any other
  answer. With no `choices` the card is the text box alone. Picking a choice clears the box and typing clears the pick,
  so one answer is shown and one is sent. The answer is one text; it need not be one of the choices.
- **Links to click** on the card. The app draws a question as plain text, so `ask` takes the Markdown links out of the
  question, the reason and the choices, leaves their words there, and the card lists them, up to 20, each with the host it
  leads to. A link with something in its words or address that nobody sees, such as a zero-width space or a turn of the
  writing direction, stays as written and isn't listed. Words that are an address of another host, or begin like one,
  give way to the address the link leads to. A file's name such as `links.ts` is no address; `README.md` has the form of
  one, since `.md` is a country's ending.
- **Texts to copy** on the card. The app lets nobody select that plain text either, so what the question and its reason
  have between single backticks stays there without them and is listed below the links, each with a **Copy** button: up
  to 20, each once. A choice keeps its backticks, since it is the answer as picked. A text with something
  in it that nobody sees, such as a carriage return or a turn of the writing direction, stays as written and isn't
  offered. Where the browser refuses the clipboard, the row says so and its text can be selected by hand.
- **Four agent tools**, in the namespace `souliane__inbox__questions`:
  - `ask({ question, choices?, why?, to? })` raises the card and returns `{ request, status: "open" }` at once. The
    answer comes later to the conversation that asked, as one message from the person who answered: `Inbox answer
    (JSON): { request, question, status, text?, choice? }` (`status` `answered`, `declined` or `expired`; `choice` the
    1-based number of the choice when the text matches one).
  - `open()` lists the session's open questions, for example after a compaction.
  - `settle({ request, answer })` closes a question the person answered in the chat. The card then reads "Answered in the
    chat, not on this card. The agent noted: …".
  - `withdraw({ request, why })` takes back a question nobody has to answer any more. The card then reads "Taken back: …".
- **A rule for the agents** (`inbox-rule.ts`, always installed): a prompt section telling them to ask every question
  through `ask`, to go on without waiting, to settle a question from the chat only when the person's message plainly
  answers it, and to take a needless one back; and a gate that refuses Things' own `pi__things__workspace__ask` while
  ours is a tool the agent can call.

The tools' kind (`souliane.inbox.questions`) is seeded once in Pi. Its one switch is asking: a place that turns it off
gets the built-in ask back, and `open`, `settle` and `withdraw` stay for the questions already asked.

## How an answer finds its agent

1. `ask` raises the request from its own call (`raiseAsAgents`), then hands the question to the server.
2. The server keeps one row per question and one persisted job that follows its request (`RequestOutcomeOf`). A restart
   resumes the job, which finds an answer given meanwhile.
3. The job sends the answer into the asking conversation (`SessionControl.send`) under the request's id, so it is placed
   once however often it is tried. An archived subagent's answer goes to the main conversation.

`settle` records the person's words first and withdraws the card second; `withdraw` does the same with its reason. If
the person answered on the card in between, the card's own answer stands and comes as usual.

## Who may settle or take back

Whether a chat message answers a question is the agent's judgement. What it can't do is fixed in code:

- A session's questions are held by that session's worker alone, so an agent never sees, settles or takes back another
  session's.
- `settle` is refused while no person has written in the conversation since the question was asked. An answer given on
  another card doesn't count.
- The card shows the words as taken from the chat by the agent, never as the person's answer on the card.

## Choices made

- **Raised from the call, not from server code.** Pi Roam lets nobody withdraw a request that server code raised for a
  session's agents (`withdrawSession` wants the worker's own raise), so a card raised there could not be closed from the
  chat. It would show no card in the transcript either.
- **Closed, not resolved.** Only a signed-in person's own answer resolves a request. A card settled from the chat is
  therefore stored as closed, and its words are kept by this plugin and shown on the card.
- **A type of its own.** Things' `Question` refuses an answer that is not one of its `choices`, and draws radio buttons
  only when choices are given, so a text box beside them needs another request type.

## Develop

The set-up and the commands: [`CONTRIBUTING.md`](../../CONTRIBUTING.md).
`npm test` runs the pure tests, the server tests and the end-to-end tests on a real server with real session workers;
`npm run test:page` the card's. The card in a real browser is `test/pictures.test.ts`, run by `npm run browser`.
