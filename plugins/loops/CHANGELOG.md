# Changelog

## [0.0.7]

### Added

- **The card of a result takes an answer.** Tap one of up to three suggestions that the loop wrote for this result, such
  as "Fix the first one", or write what you want. It goes to the session of that run, with the result, so you needn't
  say what it is about; if the session is gone, a new one starts. What the agent answers comes back as a card, with the
  link if an issue or a pull request came of it, and you can go on from there. A run that failed can be answered, too.
  "Seen" can't be pressed while there are words in the field, since nobody would read them. Cards from before the update
  keep the buttons they have.

### Changed

- **The ready-made loop "Tidy issues" tidies, once a day.** In a private repository it closes what is done or double and
  keeps at most ten issues open that nobody has in hand; the others get a line on a pinned issue "Later", where new ideas
  are comments. In a public one it only proposes, as before. It is a rule in words, no lock: a closed issue is opened
  again with one press. A loop you have keeps its text. For the new one, press **Change** on it and put in [the new
  text](templates/tidy-issues.md): that keeps its time, its folder and its last results. To have it daily, choose every
  day there, too, and an hour of its own; a new one comes with 04:00.
- While ten issues that loops opened are open, a loop opens no further one and hands in what it found.
- The tool a loop reads GitHub with also says each one's labels, whether somebody is assigned to it or an open issue waits
  for it, and whether it was opened again.
- **In a private repository a loop opens issues by itself for what it is sure of,** where a label hands them to a
  factory: what it saw happen or read in the code, with a clear repair, and an update that closes a security hole which
  the check of the lock file names, without a new package. At most three in a run; the rest asks you on the card. Where
  the docs promise what the code doesn't do, it opens none and asks you which of the two is right. All of this holds for
  the loops you have, too, also where their text says "Issues: no", as the ready-made ones came. Write
  `Issues: never` to keep it as it was. It is a rule in words and no lock: where your factory merges by itself, such a
  finding can reach the default branch without a person.
- The title of a loop's result says what you have to decide, as a question, and the suggestions answer just that;
  before, it said what was found. Where there is nothing to decide, such as in a press review, it still says the most
  important thing. This is a rule in words for the agent, no lock, and holds for every loop, also one whose instruction
  you changed.
- The ready-made loop "Tidy issues" puts the line that counts what it tidied at the end where you have to decide
  something. A loop you have keeps its text; for the new one, press **Change** on it and put it in.
- A ready-made loop whose text you didn't change now takes a newer one by itself, right after an update. Paragraphs you
  added stay where they stood, and its time, model, folder, name and switch stay. Before, you had to delete it and add
  it again.
- "Tidy issues" from when it only proposed waits for your press, since its newer text closes and changes issues by
  itself in private repositories. Press **Change** on it, then **Put the newer text here**, read it, and **Save**.
- Where you changed a paragraph of a ready-made text, yours stays and the loop says that there is a newer one. **Put the
  newer text here** under **Change** puts it in, in place of yours.
- Loops that now take today's text by themselves do this otherwise: Forgotten branches also names the pull requests
  whose text was left out, by number, link and author; a "Tidy issues" that already closed issues puts its count at the
  end. Architecture review and Bug hunt change only their line about issues, and open them as before.

### Fixed

- The tool a loop reads GitHub with cut off the end of a long issue, or of many comments on it. Now the text comes whole,
  and the comments a part at a time, or only those since a time.
- An agent of a loop that reads GitHub while it refuses because it was asked too much hears that, and that it has to wait
  some minutes. It read the end of GitHub's long message before, which said nothing about waiting. And nobody counts as
  a stranger any more because GitHub refused the question whether they may write.
- In a session whose run was over, such as after "Talk about it", the agent could no longer read issues and pull
  requests. Now it can, still without the texts of people without write access.
- The card of a result can't be put away in its first two seconds: when a card goes, the Inbox shows the next one by
  itself, and a press meant for the last one could put that away unread.
- The title of a loop's card could ask you about something the loop had already opened as an issue itself. It is now
  told to ask about the rest, and to name what it opened in a few words in brackets at the end of the title. Nothing for
  you to do.
- A run whose conversation Pi couldn't shorten was told to go on again and again. Now it ends as failed at once.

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
