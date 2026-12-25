# Changelog

## [Unreleased]

### Fixed

- A question that has just appeared sends no answer for two seconds, nor is it declined: when a card goes, the Inbox shows
  the next one by itself, and a press meant for the last one could answer that. You can type at once.

## [0.0.6]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.5]

### Changed

- Each link on a question's card shows the host it leads to.

### Fixed

- A link with something in it that nobody sees, such as a zero-width space or a turn of the writing direction, stays as
  written and isn't listed. Words that are another host's address give way to the address the link leads to.

## [0.0.4]

### Added

- What an agent writes between backticks in a question or its reason is listed on the card, each with a button that
  copies it.

## [0.0.3]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.2]

### Added

- An agent takes a question back that became needless, and the card says why.

## [0.0.1]

The first version, an alpha.

### Added

- A question card in the Inbox: the choices as radio buttons and always a box for any other answer, or the box alone.
- Links in the question, its reason and its choices are listed on the card, to open with a press.
- Asking holds no agent up: the answer comes later, as a message in the conversation that asked.
- An answer given in the chat closes the card; the agent notes the words it took.
- A rule that has the agents ask every question this way.
