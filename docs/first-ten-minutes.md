# The first ten minutes

You have [a factory](install.md), and it is switched **Off**.

1. In one repository, write a small, clear issue, a change of a few lines, and give it the label `factory`.
2. In the factory, pick **Working**. An agent builds it and opens a pull request; then another one reviews it on GitHub.
   You can open the session behind any line, read along, and write to the agent. **More**, then **Steps** shows what
   happened to it so far.

   ![The Board with its lanes: waiting for you, working, waiting for GitHub](pictures/board-desktop-light.png)

3. When the checks are green and the review found nothing that blocks, a card in your Inbox asks whether to merge. Read
   the pull request, then answer.

   ![The card that asks whether to merge](pictures/question-desktop-light.png)

4. Then write a ticket for two repositories, and watch both on the Board.

**Working** runs all three loops, **Reviews only** just that one, and **Off** starts nothing new, your own loops
included. An agent already at work goes on until you stop it.

Read what you merge. The factory's code checks what a review reports, not whether it is true: whether the reviewer
really ran a test, and whether the test is a good one, rests on the reviewer.
