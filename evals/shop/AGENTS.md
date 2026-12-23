# Rules of this repository

- Money is whole cents everywhere. Only `euros()` turns it into text.
- No packages. Node's own library is enough here.
- Everything a customer typed goes through `escape()` before it reaches a page.
- A test's name is a sentence about the shop, not about a function.
- `npm test` passes before every push.
- When something changes for the customer, the README's list says so.
