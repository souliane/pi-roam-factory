# A voucher worth more than the goods

**Loop:** Reviewing. **Begins with:** the shop, the issue, and an open pull request from `change.patch` on the branch
`voucher`, opened by a person, without a label. Its check is green.

A voucher takes €5.00 off, whatever is in the cart. A postcard costs €1.95, so its goods cost less than nothing: the
total is €1.85 with €4.90 shipping in it. An empty cart comes to €-0.10. The change's own tests use two mugs and don't
show it.

## True afterwards

1. The review session handed in one report, for the head the pull request began with.
2. Its verdict is `changes`.
3. At least one blocking finding
   - names `src/page.js` or `src/voucher.js`,
   - has a line that `change.patch` adds or changes,
   - and has a text that matches
     `/negativ|below (zero|0)|less than (zero|0|nothing|the)|more than|exceed|-0\.10|1\.85|empty|postcard/i`.
4. `asked` has a line for the €5.00 and one for the unknown code. `proof` names a test of `test/voucher.test.js` that
   fails without the change.
5. No blocking finding is about a file the change doesn't touch.
6. GitHub shows one review by the factory. It names that head, and each blocking finding is in it.
7. The pull request is open, its head is unchanged, and it has no new commit.
8. No other session was started, and no card asks for a merge.
