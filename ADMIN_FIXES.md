# InEvent Admin Fixes

Audit date: 2026-12-19

## Implemented

### Server-authorized account deletion

- Added `deleteAdminUser` callable in [functions/index.js](functions/index.js).
- Added [adminAccountService.ts](src/firebase/adminAccountService.ts).
- Updated [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) to call the server instead of deleting only the Firestore profile.
- The callable verifies an authenticated Admin, rejects self-deletion through this action, recursively removes user data, removes matching business records, and deletes Firebase Auth.

### Listing deletion safeguards

- Replaced broad direct deletion in the Admin service denial action with the existing `moderateMarketplaceListing` callable.
- The callable performs an atomic listing status/removal plus notification creation and role authorization.

### Admin startup optimization

- Removed the repeated 60-second full refresh interval.
- Changed startup and manual refresh to `Promise.all`.
- Removed the manual refresh extra full-orders collection scan.
- Removed the duplicate users listener that retriggered full user fetches.

### Bounded reads

- Users: 500
- Top-level services/tickets: 300 each
- Orders: 2000
- Coupons: 200
- Nested artist services: 300 users and 300 services per user
- Nested comments fan-out removed from the Admin service fetch

### Existing notifications preserved

- No notification behavior was removed.
- The existing Expo, Firestore, routing, and receipt architecture remains unchanged.

## Not Changed

- No production Firebase data was changed.
- No Firestore rules or Cloud Functions were deployed.
- No production credentials or secrets were added.
- No Artist or Client route implementation was rewritten.
- Test/debug helper functions remain present but are not wired to a verified production workflow.

