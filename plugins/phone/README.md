# Phone

`souliane.phone`: your phone says when something waits for you in Pi's Inbox: "2 things wait for you", and a link.
Not a word of what it is about.

## Set it up

1. You need a server for [ntfy](https://ntfy.sh), an open app for messages to phones: one of your own, or the public
   one at `https://ntfy.sh`. Pi has to reach it, and so does your phone.
2. An admin of Pi opens **Phone messages** in Pi's Settings and writes the server's address there. If the server asks
   for one, also an access token. It only needs to write to the topics people use.
3. Each person opens their own settings, **Phone**, and writes a topic: a name they choose, which they follow in the
   ntfy app on their phone. **Send a test** shows whether it arrives.

Where the server lets anybody in, as the public one does, **a topic is as good as a password**: whoever knows it reads
the messages and can send you some. Take a long one nobody guesses.

The link needs an address of your Pi. It is the first one in Pi's Settings under **Public address**; without one the
messages have no link.

## When it tells you

- Once for each thing that waits for you: a question of an agent, a card before a merge, the news of a loop. It counts
  what Pi's Inbox counts, whoever asked.
- What is new waits about half a minute. More that comes meanwhile is in the same message, and what you answered by then
  is in none.
- At most one message in ten minutes. What comes sooner is in the next one.
- No reminders. The next message comes with the next new thing, and counts everything that still waits.
- When you write your first topic, what waits already is one message. Take the topic out, and nothing is sent any more.
- Only to the person whose Inbox it is. Nobody else sees or changes your topic in Pi, an admin neither.

A message that didn't go out is tried again ten minutes later, and your settings say why it didn't. If Pi stops in just
the wrong moment, one message may come twice.

## What leaves Pi

The number of things, the link to your Inbox, and your topic. Whoever runs the ntfy server sees these, and so learns
from the link where your Pi lives. With a public server, better give Pi no public address, or run a server of your own.
No title, no name, no repository.

Pi's server calls the address an admin wrote, which has to be https unless it is this machine itself, and follows no
redirect to another one. The access token lies in Pi's Secrets, and no page shows it again. Another address forgets it.
Any person of this Pi can have it write to a topic of their choice, but only the number and the test.
