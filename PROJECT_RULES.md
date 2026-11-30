# Task Scope: Client Home Navigation Fix

## Objective
Fix the specified navigation issue in Client Home and its nested subpages.

## Allowed Changes
- The affected Client Home route files.
- Necessary route configuration or layout changes directly related to the issue.
- Minimal supporting changes required to restore the intended navigation flow.

## Protected Boundaries
- Do not redesign the UI.
- Do not change Admin or Artist navigation.
- Do not modify authentication or Firebase data logic.
- Do not remove or duplicate existing features.
- Do not change unrelated routes or shared components without approval.

## Acceptance Criteria
- The intended screen opens correctly.
- Back navigation returns to the expected previous screen.
- No duplicate screens, redirect loops, or unexpected stack resets occur.
- Existing Client Home features still work.
- Relevant checks pass, and unverified behavior is disclosed.

## Approval Rule
If additional files or broader changes are necessary, explain why and obtain approval before expanding the scope.