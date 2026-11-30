# 2026-11-30: "Keep my changes" could overwrite a colleague's edit

**Severity:** SEV2 (data integrity) · **Detected by:** end-to-end test "CAPSTONE" before release

## Impact
After a version conflict, choosing **Keep my changes and save again** sent every field that differed
from the colleague's version. That included fields this user had never touched, so the colleague's edit
to them was reverted without anyone noticing: the exact "silent overwrite" the capstone forbids.

## Root cause
The editor computed "changes" by comparing the draft with the *new* baseline (the colleague's version)
instead of remembering which fields *this user* edited. The draft still held the old values of untouched
fields, so they looked like changes.

## Fix
On "keep my changes", the editor computes the user's own edits (draft vs. the version they started from),
then builds the new draft as `{ ...theirVersion, ...myEdits }` with the baseline set to their version.
Untouched fields keep the colleague's values; only the user's edits are sent.

## Regression tests
- `TaskEditor.test.tsx`: "keep my changes re-applies only my edits on top of the newer version" asserts the second PATCH body is exactly `{ version: 4, priority: 'high' }`.
- E2E "CAPSTONE": after the owner keeps their priority change, the manager's title is still there after a reload.

## Lessons
Conflict resolution must be tested end to end with two real users. Unit tests that only checked the
conflict banner passed while the merge was wrong.
