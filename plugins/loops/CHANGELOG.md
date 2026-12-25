# Changelog

## [Unreleased]

### Fixed

- The card of a result can't be put away in its first two seconds: when a card goes, the Inbox shows the next one by
  itself, and a press meant for the last one could put that away unread.

## [0.0.6]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.5]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.4]

### Fixed

- The question of a run that was stopped or given up leaves the Inbox with it.

## [0.0.3]

### Changed

- "Delete sessions after" is no longer a setting: it is three days. A list with another number keeps it.

### Fixed

- A ready-made loop is added when you save it, not when you pick it, and the page says that it is saved.
- A loop without a model of its own takes the one Pi shows for new sessions, also where nobody chose it yet. Its
  switch refused then.
- A loop's agent reads issues and pull requests through a tool of its own, which gives it no text of people without write
  access.

## [0.0.2]

### Added

- A folder of its own for what a run downloads, which goes when the run ends.

### Changed

- A loop's agent takes a question back that became needless, so its run no longer waits for the answer.

## [0.0.1]

The first version, an alpha.

### Added

- Lists of loops in any place of Pi, with their times, results as documents and in the Inbox, and seven ready-made
  ones to start from.
