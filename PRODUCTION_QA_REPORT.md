# InEvent Production QA Report

Date: 2026-11-30
Checkpoint branch: `backup/production-audit-2026-11-30`
Checkpoint commit: `c147c46fd2b36f4855b000a1531090a8fff8f9a4`

## Release status

**NOT RELEASE-READY — local build and focused tests pass, but production Firebase deployment, native devices, payment providers, emulator checks, and store delivery are not verified.**

GitHub push of the safety checkpoint was attempted and failed because Git authentication rejected the HTTPS credentials. The checkpoint exists locally and must be pushed by the repository owner before this report is considered backed up externally.

## Highest-priority findings

1. **Open phone, email, password-reset, test, and analytics collections**
   - Firestore rules allowed public writes to verification, reset, test, and analytics collections.
   - Risk: unauthorized writes, data poisoning, account/verification misuse, and test-data exposure.
   - Remediation: denied server-managed verification/reset collections, restricted test collections to Admin, and denied direct analytics writes.
   - Evidence: [firestore.rules](/C:/Users/younesstalha/Desktop/inevents-last-version--master/rules/firestore.rules).

2. **Orders could be deleted by the assigned artist**
   - The order deletion rule allowed either participant to delete records that are shared business data.
   - Risk: artists could delete customer order history or evidence.
   - Remediation: client-only cancellation/deletion for the client; Admin retains deletion.
   - Evidence: [firestore.rules](/C:/Users/younesstalha/Desktop/inevents-last-version--master/rules/firestore.rules).

3. **Order creation did not explicitly require unpaid status**
   - Client order creation previously depended on the status without explicitly rejecting paid or privileged payment values.
   - Risk: client could create an order with inconsistent payment state.
   - Remediation: creation now requires `paymentStatus == unpaid`.
   - Evidence: [firestore.rules](/C:/Users/younesstalha/Desktop/inevents-last-version--master/rules/firestore.rules) and [orderService.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/firebase/orderService.ts:156).

## Other audited findings

### Authentication and role routing

- Authentication restoration reloads Firebase Auth, reads `users/{uid}`, synchronizes verification state, and then restores role data in [AuthContext.tsx](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/context/AuthContext.tsx).
- Client, Artist, and Admin layouts contain role checks and redirect behavior.
- Push token registration runs when a user exists and may register repeatedly across active-state transitions; the listener is bounded by UID and lifecycle cleanup.
- Firebase verification/reset collections are now denied at Firestore level. These flows must continue to use Firebase Auth/server mechanisms.

### Marketplace and Home

- Search already uses lightweight Algolia summaries, a seven-item service page size, cache, cursor pagination, tab-local loading, and artist lazy loading.
- [Home ticket consolidation](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app/(client)/(tabs)/home.tsx) removed the separate full-service fetch. Initial Home content is now not blocked by a full service collection scan.
- Home uses one `fetchAllTickets()` call for event count and trending tickets after initial KPI layout.
- Refresh still fetches tickets and counts as an explicit user action.
- Service detail fetch behavior is in [fetchAllServices.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/firebase/fetchAllServices.ts).
- Listing thumbnail support exists in [storageService.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/firebase/storageService.ts), [mediaCompression.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/firebase/mediaCompression.ts), and [legacyServiceThumbnails.js](/C:/Users/younesstalha/Desktop/inevents-last-version--master/functions/legacyServiceThumbnails.js).

### Booking and payment

- The implementation creates pending `orders/{id}` records with `paymentStatus: unpaid`.
- No production payment-provider confirmation callback or paid-order write path was found.
- Local order creation, status transitions, moderation, and notification routing are present.
- Real customer charges were not attempted, and no payment result is claimed.

### Notifications and moderation

- Announcement, message, order, and listing status notifications have Cloud Function and routing coverage.
- Service/ticket moderation uses an Admin-authorized callable and transaction/notification handling.
- Notification listeners are role-aware and limited in result size where implemented.

### Security rules

- Public reads remain necessary for public services, tickets, artist profiles, categories, settings, and marketplace discovery.
- Public write and insecure development collections were restricted.
- Remaining rule-sensitive areas require emulator testing: order create/update/delete, role changes, user profile updates, service/ticket writes, coupons, invoices, chats, wallet, payout, and broadcast moderation.

## Source changes

- [home.tsx](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app/(client)/(tabs)/home.tsx): removed full service fetch from initial and refresh data flows.
- [firestore.rules](/C:/Users/younesstalha/Desktop/inevents-last-version--master/rules/firestore.rules): tightened order creation/deletion and closed open verification/test/reset/analytics writes.
- [firestore.rules.test.js](/C:/Users/younesstalha/Desktop/inevents-last-version--master/rules/firestore.rules.test.js): added focused rule regression assertions.

## Validation performed

### Passed

- 15 combined Home/routing/Firestore-rule tests passed.
- 28 Cloud Functions tests passed.
- Expo web export passed.
- Cloud Functions syntax/import check passed.
- Live Expo web app restarted and Search displayed the Services tab with service cards.
- Live tab check showed the Prestataires tab loaded 11 lightweight artist cards.
- Live Home check showed Events `0`, Artists `11`, Services `0` and removed the unbounded service-card fetch.

### Measured evidence

- Local Expo web cold Search and card timings were already recorded in prior work and remain approximate:
  - Navigation to first visible card: ~1.96 s
  - Navigation to marketplace request start: ~1.21 s
  - Callable round trip: ~406 ms
  - First-card layout after request effect: ~486 ms
  - Listing image completions: ~3.03–3.69 s
- These are local development measurements, not native-device or production results.
- Actual Firebase read counts and payload sizes were not available from the browser session and are not estimated in this report.

### Blocked or not tested

- GitHub push: HTTPS credentials rejected.
- Native iOS/Android build and device matrix.
- Firebase emulator suite and deployed rules.
- Real Firebase/Algolia production latency and read billing.
- Storage metadata dimensions/payload bytes for the live service records.
- Push delivery on physical devices and APNs/FCM provider credentials.
- Real payment-provider and webhook tests.
- App Store/Play Store submission.
- Automated UI test suite is absent.

## Known build diagnostics

`npx tsc --noEmit` reports 20 existing diagnostics, including React 19/Expo navigation/ref and component prop mismatches in Home, Search, AdminPanel, and Artist components. The reported count also includes pre-existing diagnostic areas outside this audit fix. A complete clean build is not claimed.

## Remaining bottlenecks

1. `fetchAllTickets()` scans all users and then one ticket subcollection per user, creating `1 + users` reads and a collection fan-out.
2. Home, Auth, and App contexts still initialize multiple independent listeners/request flows.
3. Search/Algolia first-page and image timing should be measured with native Performance API/Network panel and Firebase emulator billing traces.
4. Firestore rules need emulator coverage and should be deployed in a controlled rules-only staging release.
5. Verification/reset collection rules may break legacy client code that directly reads/writes them. Those flows need verification to use Firebase Auth only.

## Required before production release

1. Repository owner pushes the checkpoint branch and configures a valid credential.
2. Run Firebase Emulator Suite for auth, Firestore, Functions, and rules.
3. Deploy rules and Functions to staging with dedicated test accounts.
4. Run iOS/Android device matrix for roles and deep links.
5. Complete storage metadata checks and native image timing before/after migration.
6. Complete real push certificate/provider setup in staging.
7. Complete payment sandbox/webhook flow before enabling real charges.
8. Resolve or baseline all TypeScript diagnostics.
9. Capture repeated cold/warm native measurements and Firebase billing read counts.
