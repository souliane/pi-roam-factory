// What gh says while GitHub refuses for having been asked too much. It is as long as it is today, with its point at the
// beginning; the numbers are made up.

const AND_ON =
	"If you reach out to GitHub Support for help, please include the request ID ABCD:123456:1234567:12345678:12345678 and timestamp 2026-01-01 12:00:00 UTC. For more on scraping GitHub and how it may affect your rights, please review our Terms of Service (https://docs.github.com/en/site-policy/github-terms/github-terms-of-service) (HTTP 403)";

/** The allowance of an hour is used up. */
export const USED_UP = `gh: API rate limit exceeded for user ID 1. ${AND_ON}`;

/** Every way it says so: used up, asked too fast, and by the status alone. */
export const REFUSALS = [
	USED_UP,
	`gh: You have exceeded a secondary rate limit. ${AND_ON}`,
	"gh: Too Many Requests (HTTP 429)",
] as const;
