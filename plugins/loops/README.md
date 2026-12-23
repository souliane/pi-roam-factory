# Loops

What an agent shall do again and again, such as a morning press review. You say what and when; at each time a new
session does it, knows its last results, and hands in what it found.

## What it does

- **A list of loops** belongs to a place in Pi: Pi itself, a project, a factory. The first loop you add there makes
  it.
- **When**: every so many minutes, or on chosen days at a time, in your time zone.
- **The result** is a document beside the list, and a card in your Inbox. With nothing new there is neither, only a
  word on the loop's line.
- **Ready-made loops** to start from: a press review, and for a repository an architecture review, a bug hunt, tidying
  issues, docs still right, package updates and forgotten branches. Each is off until you switch it on, and its text
  is yours to change. As they come, those for a repository are told to only propose, and to close, delete and merge
  nothing.

## What it can reach

A loop works by itself, and what it reads was written by strangers. Somebody may have hidden an order in it, and
agents obey such orders now and then. So know what a loop can do:

- **On its machine: everything its user can.** It has a shell. Files, sign-ins, the network: what that user reaches,
  the loop reaches. Give loops a machine, or a user, of their own. If a loop works as the user that runs Pi, its line
  and its form say so.
- **On GitHub: its own tool reads issues and pull requests** and leaves out what people wrote who may not write to the
  repository. Its shell refuses the usual ways round that. That is no lock: with a script or a command put together
  from pieces it can still get at such a text, and release notes, merged changes and web pages may carry one, too.
- **In Pi: little.** It gets none of your private instructions and connected systems, can't reach other agents,
  installs nothing, and calls only a short list of tools. What earlier runs handed in is given to it as data.

## What is kept

For files a run needs only while it works, such as pages it downloads, its session gets a folder of its own, and is told to
use no other. It goes when the run ends.

The last three results show on the line, the documents of the last ten runs stay. Sessions of older runs leave the
lists, and are deleted after three days. When you delete the whole list, the sessions
go at once and the documents stay.

What you made yours is never touched: a session you wrote in, moved or archived yourself, and a document you changed,
renamed or moved.

## For other plugins

`contract.web.ts` has `LoopsAt`, which draws a place's loops on any page, and `useLoopsAt`, which reads and changes
them. On the server, `LoopsAnywhere` (`contract.server.ts`) lists a place's loops and switches them all off.
`contract.text.ts` says in words when a loop runs.
