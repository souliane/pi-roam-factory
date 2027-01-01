# Changelog

## [0.0.7]

### Changed

- When a message to your phone can't go out, the status line says so on every page, and why. It goes once a message or a
  test has gone through.
- Your phone no longer rings for a loop's result that asks you nothing, nor for a failed run or a deleted loop. These
  wait in your Inbox and are counted as news when a message goes out for something else. A loop's card that does ask is
  counted among the things that wait for you, as are loop cards from before the update.

## [0.0.6]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.5]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.4]

### Changed

- Your phone stays quiet while you are in Pi, on any device. Ten minutes after you left comes one message, if something
  still waits for you, and no further one until you have been back; after twelve hours one more, if something new waits.
  Before, each new thing could bring one, every ten minutes.
- What you saw open in the Inbox is no reason for a message later.
- A loop's news is counted by itself: "2 things wait for you, 1 piece of news".

## [0.0.3]

The first version, an alpha.

### Added

- A message to your phone when something new waits for you in Pi's Inbox: how many things and a link, never what they are.
  Once for each thing, without reminders.
- An ntfy server of your choice, set by an admin of Pi, with an access token if it wants one.
- A topic and a test for each person, in their own settings. Without a topic nothing is sent.
