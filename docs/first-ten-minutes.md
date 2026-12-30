# The first ten minutes

You have [a factory](install.md), and it is at work. If you chose **Off**, pick **Working** first.

1. In one repository, write a small, clear issue, a change of a few lines, and give it the label `factory`.
2. Within some minutes an agent builds it, and another one reviews it on your machine. Then the factory opens the pull
   request. On a machine that is short of memory or disk, the first agent waits [until there is room for
   it](settings.md#how-many-agents-work-at-once); its line on the Board says why. You can open the session behind any
   line, read along, and write to the agent. **More**, then **Steps** shows what happened to it so far.
3. When the checks are green and the review found nothing that blocks, its line on the Board stands under "Waiting for
   you". Read the pull request, then press **Answer** there, or wait for the card in your Inbox, which comes [up to
   twenty minutes later](work.md#when-a-card-comes). Answer with a button, or by writing what you want changed first. A
   longer answer is safer on the Board: a card in the Inbox can go while you type, such as when somebody pushes, and your
   words with it.

   ![The card that asks whether to merge](pictures/question-desktop-light.png)

4. Then have [a ticket for two repositories](work.md#a-ticket-for-many-repositories) written: tell a chat in the
   factory's project what you want in which two, and watch both on the Board.

**Working** runs all three loops, **Reviews only** just that one, and **Off** starts nothing new, your own loops
included. An agent already at work goes on until you stop it.

Read what you merge. The factory's code checks what a review reports, not whether it is true: whether the reviewer
really ran a test, and whether the test is a good one, rests on the reviewer.
