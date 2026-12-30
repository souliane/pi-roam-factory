# Phone

`souliane.phone`: once you have left Pi, your phone says that something waits for you in the Inbox: "2 things wait for
you, 1 piece of news", and a link. Not a word of what it is about.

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

- Never while you are in Pi: on whatever device, a page of it is open in front and you touched it in the last five
  minutes. You see the Inbox there, and what you saw open in it is no reason for a message later.
- Ten minutes after you left, one message, if something still waits for you. Its numbers are the ones of that moment,
  so what was answered in a chat or went away by itself is in none.
- One message for each absence. Whatever comes after it sends no further one until you have been in Pi again. Only
  when twelve hours have gone by and something new waits, one more.
- What waits for an answer, such as a question of an agent, a card before a merge or a loop's card that asks you
  something, is counted as things. A loop's card that asks nothing is news: what it found or did, a run that failed, a
  loop that was deleted. News sends no message. It is counted by itself where one goes out for something else: "2 things
  wait for you, 1 piece of news".
- When you write your first topic, what waits already is one message, once you have left. Take the topic out, and
  nothing is sent any more.
- Only to the person whose Inbox it is. Nobody else sees or changes your topic in Pi, an admin neither.

For this, a page tells Pi's server that you are there, at most once a minute, and at once when the Inbox comes into
view or goes out of it. The server keeps the time in memory only, and nobody can read it. After a start, Pi waits ten
minutes before it takes anybody for gone.

A message that didn't go out counts as none: it is tried again ten minutes later. Until one goes through, or a test does,
the status line says on every page that your phone gets no messages, and why; so do your settings. If Pi stops in just
the wrong moment, one message may come twice.

## What leaves Pi

The number of things and of pieces of news, the link to your Inbox, and your topic. Whoever runs the ntfy server sees
these, and so learns from the link where your Pi lives. With a public server, better give Pi no public address, or run a
server of your own.
No title, no name, no repository.

Pi's server calls the address an admin wrote, which has to be https unless it is this machine itself, and follows no
redirect to another one. The access token lies in Pi's Secrets, and no page shows it again. Another address forgets it.
Any person of this Pi can have it write to a topic of their choice, but only the numbers and the test.
