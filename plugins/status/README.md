# Status line

One short line in Pi's title bar, on every page: how much room Pi's machine has, what is left of your AI allowance, and
what other plugins find worth telling. "Load 1.4 · Memory 60% · Disk 41% · AI 20% until Mon 10:00".

Only what needs you takes a colour. A press opens the details. On a phone it says the two things that matter most now.

## What it reads

- **Pi's machine:** load, memory and disk, every minute while a page is open somewhere. Nothing of it is stored. If your
  agents work on another machine, these figures say nothing about that one.
- **The AI allowance,** if you name a place that tells it.

Whoever may see things in Pi sees the line and its details, the names of the sign-ins too. Only an admin sees and sets
where the allowance is told, since that is a file on Pi's own machine or an address.

## The AI allowance

Pi Roam doesn't say what is left of an allowance. So the settings of the status line can name a place that does: a web
address, or a file on Pi's machine. It holds JSON in this form; anything else in it is ignored, and nothing but names,
shares and times is taken from it.

```json
{
  "generated_at": "2026-12-22T12:00:00Z",
  "logins": [
    {
      "label": "ada",
      "disabled": false,
      "models": {
        "large": {
          "observed_at": "2026-12-22T11:58:00Z",
          "five_hour": { "utilization": 0.3, "reset": 1797951600 },
          "seven_day": { "utilization": 0.82, "reset": 1798448400 }
        }
      }
    }
  ]
}
```

- `utilization` is the share used, from 0 to 1; `reset` when the window begins anew, in seconds since 1970. Either
  window may be missing.
- The models of a sign-in share its windows: what was observed last counts, and the fullest window is shown.
- A window that began anew since it was observed is "not known", never "full again".
- What was written more than 30 minutes ago isn't shown as if it were true now.
- A window more than a year away is left out.
- At most 256 KB, within 10 seconds, and an address may not send on to another one. It is asked without any sign-in.

## For other plugins

A plugin adds figures of its own with `StatusParts` from [`contract.web.ts`](contract.web.ts), on the page:

```ts
self.contribute(StatusParts, { name: "acme.orders", order: 50, component: OrdersInStatus });
```

The component reads what it needs and hands on two or three words each, with how they stand (calm, tight, wrong) and what
the details show. Without this plugin nobody reads that. Factory adds "2 at work" and "1 waits for you" this way.
