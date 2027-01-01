# Changelog

## [0.0.7]

### Removed

- The agents' tool `done` is gone: `change` with `state` "done" and a `proof` ticks items off, several at once. A
  session from before the update may still call `done`: it is told that there is no such tool, and finds `change` in its
  list. There is nothing to do.

## [0.0.6]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.5]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.4]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.3]

Nothing changed here: all plugins of this repository carry the same number.

## [0.0.2]

### Fixed

- The button below the message field stands on one line with the model's name.

## [0.0.1]

The first version, an alpha.

### Added

- A to-do list in a session or a place: the main agent keeps it with its tools and always knows what is open, subagents
  report on their own items, and people see it beside the chat, tick off, add, change and move.
