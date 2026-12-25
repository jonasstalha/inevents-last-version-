# InEvent Admin Performance Report

Audit date: 2026-12-19

## Findings Before Optimization

Based on code inspection:

- Admin startup fetched users, services/tickets, coupons, and financial data sequentially.
- Admin startup repeated the full fetch every 60 seconds.
- Users, services, tickets, coupons, and orders collection reads were unbounded.
- Realtime listeners independently watched services, tickets, orders, and users.
- Nested service loading scanned all users and each user's services/comments.
- Manual refresh repeated data fetches and independently scanned all orders again.
- No read limits were applied to coupon or nested service queries.

## Fixes Implemented

| Area | Before | After |
|---|---|---|
| Startup | Sequential 4-stage fetch | Parallel fetch in one initialization pass |
| Periodic refresh | Every 60 seconds | Removed |
| Users | Unbounded collection | `limit(500)` |
| Top-level services | Unbounded collection | `limit(300)` |
| Top-level tickets | Unbounded collection | `limit(300)` |
| Orders | Unbounded collection | `limit(2000)` |
| Coupons | Unbounded artist query | `limit(200)` |
| Nested services | All artists, all subcollections, comments fan-out | Artist role query + parallel subcollection reads, both capped at 300 |
| Realtime listeners | Unbounded service/ticket/order listeners | Capped listeners |
| Manual refresh | Full fetch plus separate order scan | Parallel full fetch without extra order scan |

## Measured Validation

The following are verified rather than claimed:

- 44 Node tests passed.
- Expo web export passed.
- Cloud Functions syntax passed.
- Source assertions verify the removed interval and read limits.
- `npx tsc --noEmit` is not clean because of existing repository diagnostics outside this change. The changed service files added no output in the focused TypeScript grep; the Admin panel has an existing React 19/Expo modal prop diagnostic.

Actual native and live-Firestore performance measurements are not available in this environment:

- No staged emulator trace
- No live Firestore read-count trace
- No native network trace
- No production collection-size billing report

## Required Performance Acceptance

Run against staging with repeated cold/warm measurements:

1. Capture read counts and payload bytes for users, services, tickets, orders, coupons, and nested services.
2. Record dashboard navigation to interactive state.
3. Record users/services/financial tab navigation.
4. Repeat with 10, 1,000, and 10,000+ records.
5. Test slow 3G and offline cache behavior.
6. Verify real-time updates still arrive after a staged write.
7. Confirm no stale state after approve/remove/create/update/delete operations.

