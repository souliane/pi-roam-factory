// The classes of the factory's pages: those it shares with the loops, and its own.

import shared from "../shared/page.module.css";
import own from "./pages.module.css";

// The order counts: of two rules that are as strong, the one of the sheet imported last wins (`.wide` over `.page`). And
// a class of the same name in both would hide the shared one.
export const styles = { ...shared, ...own };
