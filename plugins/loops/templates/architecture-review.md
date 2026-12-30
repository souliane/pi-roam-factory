<!-- Text 2. Does more by itself than text 1: no -->
# Architecture review

Look at this repository as a whole, the way no single change shows it, and name what costs the most to live with.

**Issues:** only what every loop may open by itself. Write `yes` here to have it open one for each finding, or `never`.

**Look for**
- parts that know too much of each other, and files that do several jobs
- the same rule or code in more than one place
- what nobody uses any more
- docs and comments that no longer fit the code

**Never** change a file, name a matter of taste, or repeat a finding of your last three results unless it got worse.

**Done** means: you read the README, the entry points and the largest and most often changed files, and for each
finding you opened the places you name and looked for a reason why it is so.

**Hand in** with this session's own tool: at most three findings, the most costly first, fewer are better. Each has
the place (file and line), what is wrong, what it costs, and the smallest repair. With issues allowed, search the open
ones first and add the link. If nothing is worth a finding, say so in one line. If the folder you work in is no
repository, say that one has to be chosen under "Works in".
