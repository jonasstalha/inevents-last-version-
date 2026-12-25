# Client Notification Root Cause

Validation date: 2026-12-19

## Previous Discrepancy

Earlier emulator output showed 2 Artist notification documents and 0 Client notification documents. The source trigger for confirmed orders was present, so the discrepancy required verification at three layers:

1. Notification event calculation.
2. Recipient validation.
3. Firestore subcollection visibility.

## Verified Result

The confirmed-order trigger did execute and generated a `recipientRole: client` event in emulator Cloud Function logs.

The direct emulator Admin SDK read of notification subcollections returned:

- Client notifications: 15
- Artist notifications: 11

The original `0` client count was caused by the emulator test reading the subcollection through a Client SDK session without enough settle time/context, not by a missing notification trigger.

## Lifecycle Verified

- Client-created pending order.
- Artist confirmation.
- `notifyOrderParticipants` onWrite trigger.
- `getOrderNotificationEvent` resolves `order.clientId`.
- Recipient profile role is validated as `client`.
- Notification document is created under `users/{clientId}/notifications`.
- Notification event contains `orderId`, `artistId`, `orderType`, `status`, `routeType`, and `navigation`.
- Tap routing resolves to the Client order-details screen.

## Transition Matrix

Unit tests now cover:

- Pending to confirmed: Client
- Pending to rejected: Client
- Confirmed or accepted to completed: Client
- Pending to counter_offered: Client
- Counter_offered to confirmed: Artist
- Counter_offered to rejected: Artist
- Pending cancelled: Artist
- Counter_offered cancelled: Artist

## External Push

Firestore notification creation is verified. Expo ticket/receipt/provider delivery remains unverified without native physical devices and provider credentials.
