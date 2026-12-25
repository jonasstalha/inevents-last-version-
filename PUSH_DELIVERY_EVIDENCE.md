# Push Delivery Evidence

Validation date: 2026-12-19

## Evidence Verdict

**Push notification implementation is source-complete, but physical delivery is not proven.**

No Expo push tickets, Expo receipts, OS notification screenshots, or physical-device taps were available. Emulator functions are locally executed and external push network calls are not evidence of provider delivery.

## Emulator-Verified Behavior

The emulator run executed:

- Order creation and status update triggers.
- Message creation trigger.
- Admin announcement publication callable.
- Listing moderation callable.
- Notification subcollection creation and trigger execution.

Final emulator workflow:

- Direct emulator Admin SDK notification reads:
  - Artist: `11`
  - Client: `15`
- Coupon and listing workflows returned successful responses.

The Firestore notification trigger path was loaded and executed under the emulator for order, message, listing, and announcement-related events.

## Source-Verified Architecture

- Expo token storage and cleanup: [pushNotifications.ts](src/services/pushNotifications.ts)
- Auth lifecycle registration: [AuthContext.tsx](src/context/AuthContext.tsx)
- Tap and cold-start handling: [app/_layout.tsx](app/_layout.tsx)
- Role-aware routing: [orderNotificationRouting.ts](src/services/orderNotificationRouting.ts)
- Cloud Function delivery and receipt logic: [functions/index.js](functions/index.js)

## Not Verified

The following require physical staging/native builds:

| Evidence item | Status |
|---|---|
| Expo push ticket | Not available |
| Expo push receipt | Not available |
| Android foreground display | Not tested |
| Android background display | Not tested |
| Android terminated-app display | Not tested |
| iOS foreground display | Not tested |
| iOS background display | Not tested |
| iOS terminated-app display | Not tested |
| OS tap navigation | Not tested |
| Invalid token cleanup | Source implementation only |
| Duplicate token delivery prevention | Source implementation plus routing tests only |

## Required Before Release

Provide at least one iOS and one Android physical staging build with:

1. Real Expo push tokens.
2. Captured Expo ticket IDs.
3. Captured Expo receipt status.
4. Foreground, background, and terminated delivery timestamps.
5. OS-level tap screenshots.
6. Correct destination and notification read-state verification.

