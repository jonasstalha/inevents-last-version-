# InEvent Admin Production Readiness

Audit date: 2026-12-19

## Release Verdict

**Not yet fully production-ready.**

Code-level P0/P1 fixes and validation have been implemented, but staging deployment, live emulator testing, native builds, and physical-device notification tests remain mandatory.

## Status Definitions

- **Fixed and verified:** source change and automated/build validation pass.
- **Fixed but not fully verified:** code implementation complete but staging/runtime evidence is missing.
- **Still broken:** a known repository defect remains.
- **Requires physical-device testing:** only a real device can prove the behavior.
- **Requires production configuration:** external credentials/build/deployment are required.

## Status Matrix

| Area | Status | Evidence |
|---|---|---|
| Admin account deletion | Fixed and verified in source; runtime staging required | Callable and client service added; 44-test suite passed |
| Listing moderation | Fixed and verified in source; staging callable required | Existing callable now used for deny/removal |
| Admin startup fan-out | Fixed and verified in source/build | Parallel fetch, read limits, interval removed |
| Admin large-list safeguards | Fixed but not fully verified | Limits added; staged record-size tests remain |
| Firestore security rules | Fixed but not fully verified | Existing rules source assertions pass; emulator/deployment missing |
| Admin coupons | Fixed but not fully verified | Direct writes remain but limits and confirmations exist |
| Dashboard statistics | Fixed but not fully verified | Uses bounded order reads; live aggregation accuracy remains to verify |
| Admin notification history | Fixed and verified in source | Existing listener and error/retry UI retained |
| Expo push implementation | Fixed/implemented but physical delivery not proven | Tickets/receipts/routing implemented |
| iOS push | Requires physical-device testing and production configuration | No iOS native project or APNs signing evidence |
| Android push | Requires physical-device testing and production configuration | Native project exists, production signing/FCM not proven |
| Staging deployment | Requires staging environment | No deployment was performed |
| Offline/slow-session behavior | Still broken / incomplete | No staged device matrix |
| TypeScript cleanliness | Still broken | Existing diagnostics remain repository-wide |
| ESLint cleanliness | Still broken | ESLint/config version mismatch |

## Mandatory Before Release

1. Deploy only rules/functions/config to an isolated staging project.
2. Run Firestore emulator tests for all Admin writes and role boundaries.
3. Create staging Admin, Artist, and Client accounts.
4. Test account deletion in staging and confirm Auth plus Firestore cleanup.
5. Test listing approve/remove from staging and confirm real-time UI consistency.
6. Test coupon create/pause/delete and validate coupon consumption in real order flows.
7. Test financial totals against controlled staging order/transaction data.
8. Configure staging APNs/FCM credentials and build native iOS/Android apps.
9. Execute the physical notification matrix for all event types and app states.
10. Measure cold/warm/slow/offline/large-dataset behavior.
11. Resolve or explicitly baseline TypeScript and ESLint diagnostics.

## Release Gate

Do not release to production until staging evidence exists for items 1-10. No production Firebase data, rules, functions, or credentials were changed by this audit.
