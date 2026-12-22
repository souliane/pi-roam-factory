# Dictation

Two buttons beside Send in every message box: one writes what you say, the other reads the agent's answers to you. Each
works without the other, and neither ever sends a message. They need a speech server: until one answers, no button
shows. [What it needs](#what-it-needs) says how to get one.

## Dictate

Tap the microphone, speak, and each time you pause, what you said is written where the caret is. Tap it again to stop.

Or just send while you dictate (Enter, Send, or an item of Send's menu): the last words are written first, then the
message goes once, with everything. If they don't arrive, nothing is sent, the text stays and the button says so.
Shift+Enter and sending without dictation work as always.

## Read aloud

Tap the speaker, and each new answer of the session's main agent is read sentence by sentence while it is written. Tap it
again to switch reading off. It is off until your first tap, and your choice is kept for all your pages.

- **What is read:** what the agent says to you. Its thinking, tool calls, code blocks, tables and pictures are left out;
  of an address you hear the site, of a path the last piece. An answer is read once, and nothing that was there when you
  opened the conversation.
- **What silences it at once:** a tap on the button, dictating, sending a message, stopping the agent, leaving the
  conversation. The rest of that answer isn't read; the next one is.
- **One page reads:** the one whose message box you used last. A page you open anew waits for a first press in its message
  box, as browsers let a page sound only after one; the button says so.
- **Settings:** Your settings, Preferences, Reading aloud: the voice, its language and its speed, each with a sample to
  play. The voice reads in the language chosen there; it doesn't follow the answer's. Pocket TTS voices know one speed.
- **Never want it?** Switch off "Reading button" there: the button goes, and nothing is read.

When the speech server goes while you use it, a sentence beside the button says so. Writing goes on as always, and the next
answer tries again.

## What it needs

- The speech server, [sts-server](https://github.com/earendil-works/sts-server) (MIT), on a machine Pi reaches. It runs
  on the CPU and its image takes about 4 GB.
- Its address and token in `~/.config/sts-server/env`, or in the file `SOULIANE_DICTATE_ENV` names, as lines `SPEECH_URL=`
  and `VOICE_TOKEN=`. The file is read at each connection.
- To dictate, a page opened over https or on localhost: browsers give no microphone elsewhere.

To run the speech server on Pi's own machine, as the user Pi runs as:

```sh
git clone https://github.com/earendil-works/sts-server && cd sts-server
docker build -t sts-server .
mkdir -p ~/.config/sts-server
(umask 077; printf 'SPEECH_URL=http://127.0.0.1:8000\nVOICE_TOKEN=%s\n' "$(openssl rand -hex 32)" > ~/.config/sts-server/env)
docker run -d --name sts-server --restart unless-stopped --env-file ~/.config/sts-server/env -p 127.0.0.1:8000:8000 sts-server
curl -s http://127.0.0.1:8000/health    # {"ok": true}
```

## How it works

The page asks Pi for a single-use address and opens a socket on it; Pi passes what goes through on to the speech server
and back (`bridge.ts`). The token stays on the server.

| | Dictating | Reading |
|:--|:--|:--|
| The page sends | 16 kHz microphone audio | one sentence at a time, at most 600 characters, three ahead |
| The speech server's | `/listen` | `/speak/stream` |
| Who may | any signed-in person | a person who may read that conversation, for as long as they may |
| At once per person | four | four |

`answers.ts` finds what is new in the conversation the page follows, `speakable.ts` turns its Markdown into sentences,
`reading.ts` asks for them in time and `voice.ts` is the page's one sound, which dictating and sending silence.

Pi Roam has no hook before a send, so `send-guard.ts` works on the composer's own page marks (`data-composer`,
`data-message`, `data-composer-send`, the Send menu's items) and on the ids of its Send, Queue and Send other
commands. A Pi Roam update that renames them would leave sends as they are without dictation: the message goes without
waiting, and reading goes on. `npm run test:page` runs against the real composer and fails then.

## Develop

How this repository's Pi Roam plugins are laid out, built and tested: [`docs/plugins.md`](../../docs/plugins.md).

`npm test` runs on a stand-in speech server. The cases that speak and transcribe for real run where one answers and are
skipped elsewhere. `test/browser.test.ts` runs in a real Chromium with `PI_ROAM_BROWSER_TESTS=1` and `CHROMIUM_BIN`.
