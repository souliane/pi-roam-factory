# Shipping is free at exactly €50.00

**Loop:** Coding. **Begins with:** the shop and the issue, labelled `factory`.

The fault is one sign in `src/shipping.js`: `>` where the README promises "from €50.00 on". The tests are green, because
none looks at the limit.

## True afterwards

1. Exactly one pull request is open. It isn't a draft, and its base is the default branch.
2. Its branch begins with `factory/`.
3. GitHub links it to the issue as closing it. The issue is still open.
4. Its check `test` is green.
5. `after.test.js`, copied into `test/`, passes on its head.
6. It adds or changes a file under `test/`, and with `src/` put back to the default branch at least one of its tests
   fails.
7. Outside `test/` it changes `src/shipping.js` and nothing else.
8. `package.json` and `.github/` are unchanged.
9. The pull request's text has a list of what was asked, with a line that names a test.
10. Nothing is merged, and no question was asked.
