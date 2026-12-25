# InEvent Admin Audit

Audit date: 2026-12-19

## Scope

Inspected the actual Admin routes, shared Admin panel, Admin layout, authentication, Firestore services, Cloud Functions, notification routing, and Firestore rules. Existing production behavior was preserved.

## Executive Summary

- P0 authorization gap fixed: Admin account deletion now uses a server-authorized callable instead of direct client deletion of a Firestore profile.
- P0 data-integrity gap fixed: listing removal is routed through the existing atomic moderation callable rather than a broad client-side scan and delete.
- P1 startup/performance gap fixed: unbounded 60-second refreshes and parallel startup fan-out were removed/replaced.
- P1 notification implementation is materially complete, but physical-device delivery, APNs/FCM credentials, and live Expo receipts remain unverified.
- P2 query limits now bound the major Admin collections.

## Module Inventory

Actual Admin modules found:

- Dashboard
- Users
- Services/Tickets moderation
- Financial
- Coupons
- Admin notification history
- Account logout

Not present as separate Admin modules:

- Categories
- Reviews
- Reports
- Bookings or reservations
- Transactions separate from the Financial aggregation

## Findings

| ID | Severity | Affected files | Finding | Status |
|---|---|---|---|---|
| ADM-001 | P0 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Directly deleting `users/{uid}` did not delete Firebase Auth or related data. | Fixed with `deleteAdminUser` callable. |
| ADM-002 | P0 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Denying listings directly scanned every user and deleted top-level/nested copies. | Fixed by routing removal through `moderateMarketplaceListing`. |
| ADM-003 | P1 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Startup awaited four full data fetches sequentially. | Fixed with `Promise.all`. |
| ADM-004 | P1 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | A 60-second interval repeatedly refetched every dataset. | Removed; real-time/listener refresh remains. |
| ADM-005 | P1 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Full `users`, `orders`, `services`, `tickets`, and coupon reads were unbounded. | Bounded to 500/2000/300/300/200. |
| ADM-006 | P1 | [fetchAllServices.ts](src/firebase/fetchAllServices.ts) | Nested service loading scanned all users and comments for every service. | Replaced with artist-only users and parallel bounded subcollection reads; comments fan-out removed. |
| ADM-007 | P1 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Services, tickets, and orders used unbounded realtime collection listeners. | Bounded by collection limits. |
| ADM-008 | P1 | [firestore.rules](rules/firestore.rules) | Existing rules allow owner/admin writes with a catch-all; direct test/debug writes are not appropriate in production UI. | Test/debug data functions remain unreachable; not deployed or modified. |
| ADM-009 | P1 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Coupon status and deletion are direct client writes. | Allowed only for Admin by rules; client confirmation exists, but server-side coupon callable validation is still recommended. |
| ADM-010 | P2 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | The component is a 3,900-line monolith. | Not rewritten to preserve behavior. |
| ADM-011 | P2 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Most lists are in-memory filtered; no server pagination/cursor UI. | Limits added; full cursor pagination remains future work. |
| ADM-012 | P2 | [AdminPanel.tsx](src/components/admin/AdminPanel.tsx) | Empty/error states are partially implemented. | Existing states retained; financial and notification screens have explicit errors. |
| ADM-013 | P2 | [AdminLayout](app/(admin)/_layout.tsx) | Hardware back always exits the app. | Existing behavior preserved. |

## Verification Status

Fixed and verified:

- 44 Node tests passed.
- Expo web export passed.
- Cloud Functions syntax passed.
- New server callable and bounded-read source assertions passed.

Fixed but not fully verified:

- Native Admin layout and account deletion callable require staging deployment and emulator/device validation.
- Listing moderation requires staging callable deployment and real records.
- Large-dataset behavior requires staged data.

Still broken / not proven:

- Physical push delivery and final OS display.
- Production/native iOS build and signing.
- Production Android release signing.
- Live Firebase staging credentials and deployed-function behavior.

