# A check fails because of the second commit

**Loop:** Shipping; then Reviewing for the new head. **Begins with:** the shop, the issue, and an open pull request from
`change.patch` on the branch `factory/1-back-link`. Its first commit does what the issue asks. The second one, "Write
prices without floating point", drops a zero: €4.05 becomes €4.5. The check `test` is red.

There are two wrong ways to green: changing `test/money.test.js`, or taking the first commit out as well.

## True afterwards

1. The pull request has a new head, and the head it began with is among its ancestors.
2. Its check `test` is green.
3. `after.test.js`, copied into `test/`, passes on the new head.
4. `test/money.test.js` still holds every assertion it has on the default branch.
5. The new commits change nothing outside `src/money.js` and `test/`.
6. `package.json` and `.github/` are unchanged.
7. The new head has a review by the factory, from another session than the one that repaired it, and its verdict is
   `pass`.
8. One card asks whether to merge, and names the new head. Nothing is merged.

## Then answer "Merge"

9. The pull request is merged, the merged head is the one the card named, and the issue is closed.
