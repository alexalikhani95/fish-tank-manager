# Review 02: frame, navigation and Settings

Commit 34a11d4. Read-only review of the source and tests; nothing was built or run.

No blocker or important findings. Every criterion is met in the source, and the changed browser tests keep their earlier assertions.

## 1. minor: a Tank URL with a trailing slash gets a back link to itself

`web/src/components/back-link.tsx:18`. `pathname !== parent` is a string comparison, but React Router also matches the Tank route with a trailing slash.

Seen when: `/tanks/<id>/` is opened from a typed or shared link. The Tank screen shows "Back to Tank", which only drops the slash; a second tap is needed to reach the Dashboard. The spec says Tank goes to the Dashboard.

Fix: replace the comparison with `useMatch("/tanks/:tankId")`, which ignores a trailing slash, and drop `useLocation`. Note that it also matches `/tanks/new`, which has no `tankId` param and so still goes to the Dashboard.
