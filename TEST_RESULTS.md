# InEvent Test Results

Audit date: 2026-12-19

## Automated Tests Passed

- 44 Node tests passed across notification event logic, routing, announcement dedupe, moderation, Firestore rules assertions, performance limits, and account-deletion source boundaries.
- Cloud Functions syntax: `node --check functions/index.js` passed.
- Expo web export: passed.
- Existing notification routing suite: passed.
- Existing order notification suite: passed.
- Existing service moderation suite: passed.
- Existing Firestore rules source suite: passed.

## Validation Results

| Validation | Result |
|---|---|
| Node test suite | Passed, 44/44 |
| Cloud Functions syntax | Passed |
| Expo web export | Passed |
| Firestore rules source assertions | Passed |
| Admin bounded-read assertions | Passed |
| Admin server-deletion source assertions | Passed |
| Expo web lint | Blocked by repository ESLint mismatch (ESLint 10 vs config expecting ESLint config API) |
| TypeScript build | Existing repository diagnostics; no changed nested-service diagnostic in focused grep |
| Staging emulator | Not executed; staging credentials/emulator environment unavailable |
| Staging Firebase deployment | Not performed; production/configuration changes prohibited |
| Physical iOS notification test | Not performed |
| Physical Android notification test | Not performed |
| Slow/offline/staging UI matrix | Not performed |

## Test Coverage

Actual automated coverage includes:

- Order recipient and status events
- Admin event IDs and recipients
- Announcement audience normalization/dedupe
- Message recipient validation
- Listing moderation authorization and notification IDs
- Notification deep-link routing
- Open collection-rule regressions
- Bounded Admin reads
- Server-authorized user deletion wiring

## Not Claimed

The suite does not prove:

- Live Expo acceptance
- APNs/FCM/provider delivery
- Native foreground/background/terminated display
- Deployed callable behavior
- Firebase read latency or billing
- Real large-dataset UI behavior
- Production session expiration or offline recovery

