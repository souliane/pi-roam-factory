// The questions to GitHub's GraphQL API, as they are sent.

const CHECKS = `
fragment checks on Commit {
  statusCheckRollup {
    state
    contexts(first: 100) {
      pageInfo { hasNextPage }
      nodes {
        __typename
        ... on CheckRun {
          name conclusion startedAt completedAt detailsUrl
          checkSuite { workflowRun { databaseId createdAt event workflow { databaseId } } }
        }
        ... on StatusContext { context state targetUrl }
      }
    }
  }
  checkSuites(first: 100) { pageInfo { hasNextPage } nodes { status workflowRun { databaseId } } }
}`;

export const REPOSITORY = `
query($owner: String!, $name: String!) {
  viewer { login name databaseId }
  repository(owner: $owner, name: $name) {
    nameWithOwner url isPrivate viewerPermission viewerDefaultMergeMethod
    mergeCommitAllowed rebaseMergeAllowed
    defaultBranchRef {
      name
      target {
        ... on Commit {
          oid
          ...checks
        }
      }
    }
  }
}${CHECKS}`;

export const ISSUES = `
query($owner: String!, $name: String!, $label: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    issues(states: OPEN, labels: [$label], first: 50, after: $after, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number title url body lastEditedAt authorAssociation
        author { __typename login }
        editor { __typename login }
        timelineItems(itemTypes: REOPENED_EVENT, last: 1) { nodes { ... on ReopenedEvent { createdAt } } }
        blockedBy(first: 50) { nodes { number state repository { nameWithOwner } } }
      }
    }
  }
}`;

export const PULLS = `
query($owner: String!, $name: String!, $viewer: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(states: OPEN, first: 25, after: $after, orderBy: {field: CREATED_AT, direction: ASC}) {
      pageInfo { hasNextPage endCursor }
      nodes {
        id number title url body createdAt lastEditedAt isDraft isCrossRepository authorAssociation
        author { __typename login }
        headRepositoryOwner { login }
        headRefOid headRefName baseRefName
        mergeable mergeStateStatus reviewDecision changedFiles
        labels(first: 100) { pageInfo { hasNextPage } nodes { name } }
        closingIssuesReferences(first: 50) {
          pageInfo { hasNextPage }
          nodes { number repository { nameWithOwner } }
        }
        commits(last: 1) {
          nodes {
            commit {
              oid
              ...checks
            }
          }
        }
        own: reviews(author: $viewer, last: 20) { nodes { ...review } }
        latestOpinionatedReviews(writersOnly: true, first: 100) { pageInfo { hasNextPage } nodes { ...review } }
        comments(last: 100) { nodes { createdAt body authorAssociation author { __typename login } } }
        reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved } }
      }
    }
  }
}
fragment review on PullRequestReview {
  state body submittedAt authorAssociation author { __typename login } commit { oid }
}${CHECKS}`;

/** Asked for one pull request at a time, and only with open threads: for all at once GitHub counts it as 27 questions. */
export const THREADS = `
query($pull: ID!) {
  node(id: $pull) {
    ... on PullRequest {
      reviewThreads(first: 100) {
        pageInfo { hasNextPage }
        nodes {
          id isResolved path line
          comments(first: 50) {
            pageInfo { hasNextPage }
            nodes { createdAt body authorAssociation author { __typename login } }
          }
        }
      }
    }
  }
}`;

/** What a glance reads of one repository: 42 lists, so ten in one question cost 4 points of GitHub's allowance. */
const GLANCED = `
fragment glanced on Repository {
  defaultBranchRef { target { ... on Commit { oid statusCheckRollup { state contexts { totalCount } } } } }
  open: issues(states: OPEN) { totalCount }
  issues(states: OPEN, labels: [$label], first: 50, orderBy: {field: UPDATED_AT, direction: DESC}) {
    totalCount
    nodes { number updatedAt }
  }
  pullRequests(states: OPEN, first: 20, orderBy: {field: UPDATED_AT, direction: DESC}) {
    totalCount
    nodes {
      number updatedAt isDraft headRefOid mergeable mergeStateStatus reviewDecision
      commits(last: 1) { nodes { commit { statusCheckRollup { state contexts { totalCount } } } } }
      reviewThreads(first: 100) { nodes { isResolved } }
    }
  }
}`;

/** About `count` repositories at once: `r0` is the one that `$o0` and `$n0` name, and so on. */
export function glanceAt(count: number): string {
	const each = Array.from({ length: count }, (_, at) => at);
	return `
query Glance($label: String!${each.map((at) => `, $o${at}: String!, $n${at}: String!`).join("")}) {
  rateLimit { limit remaining }
  ${each.map((at) => `r${at}: repository(owner: $o${at}, name: $n${at}) { ...glanced }`).join("\n  ")}
}${GLANCED}`;
}

export const REPLY = `
mutation($thread: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $thread, body: $body}) { comment { id } }
}`;

export const RESOLVE_THREAD = `
mutation($thread: ID!) {
  resolveReviewThread(input: {threadId: $thread}) { thread { isResolved } }
}`;
