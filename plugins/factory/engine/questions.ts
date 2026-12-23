// The questions to GitHub's GraphQL API, as they are sent.

const CHECKS = `
fragment checks on StatusCheckRollup {
  state
  contexts(first: 100) {
    nodes {
      __typename
      ... on CheckRun { name conclusion detailsUrl checkSuite { workflowRun { databaseId } } }
      ... on StatusContext { context state targetUrl }
    }
  }
}`;

export const REPOSITORY = `
query($owner: String!, $name: String!) {
  viewer { login name databaseId }
  repository(owner: $owner, name: $name) {
    nameWithOwner url isPrivate viewerPermission viewerDefaultMergeMethod
    defaultBranchRef {
      name
      target {
        ... on Commit {
          oid
          statusCheckRollup { ...checks }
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
        timelineItems(itemTypes: REOPENED_EVENT, last: 1) { nodes { ... on ReopenedEvent { createdAt } } }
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
        id number title url body lastEditedAt isDraft isCrossRepository authorAssociation
        author { __typename login }
        headRepositoryOwner { login }
        headRefOid headRefName baseRefName
        mergeable mergeStateStatus reviewDecision
        labels(first: 100) { pageInfo { hasNextPage } nodes { name } }
        closingIssuesReferences(first: 50) {
          pageInfo { hasNextPage }
          nodes { number repository { nameWithOwner } }
        }
        commits(last: 1) {
          nodes {
            commit {
              oid
              statusCheckRollup { ...checks }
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
            nodes { body authorAssociation author { __typename login } }
          }
        }
      }
    }
  }
}`;

export const REPLY = `
mutation($thread: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: {pullRequestReviewThreadId: $thread, body: $body}) { comment { id } }
}`;

export const RESOLVE_THREAD = `
mutation($thread: ID!) {
  resolveReviewThread(input: {threadId: $thread}) { thread { isResolved } }
}`;
