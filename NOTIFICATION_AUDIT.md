# InEvent Notification Audit

Audit date: 2026-12-19

## Architecture

- Expo push-token lifecycle: [pushNotifications.ts](src/services/pushNotifications.ts)
- Token registration and logout cleanup: [AuthContext.tsx](src/context/AuthContext.tsx)
- Root foreground/background/cold-start tap handling: [app/_layout.tsx](app/_layout.tsx)
- Route validation: [orderNotificationRouting.ts](src/services/orderNotificationRouting.ts)
- Cloud Functions: [functions/index.js](functions/index.js), [announcementNotifications.js](functions/announcementNotifications.js), [userEventNotifications.js](functions/userEventNotifications.js), [serviceModeration.js](functions/serviceModeration.js), [orderNotification.js](functions/orderNotification.js)

## Event Matrix

| Operation | Trigger | Recipients | Backend handler | Recipient identity | Generated notification | Tap destination |
|---|---|---|---|---|---|---|
| New order | Client creates/updates order to pending | Associated artist | Firestore order trigger / order notification function | `order.artistId`, artist role | New Order Received | Artist order details |
| Artist confirms/rejects/completes order | Artist updates order status | Client | Firestore order trigger | `order.clientId`, client role | Confirmed/Rejected/Complete | Client order details |
| Counter offer | Artist updates to counter_offered | Client | Firestore order trigger | `order.clientId` | New Price Offer | Client order details |
| Counter decision/cancellation | Client accepts/declines/cancels | Artist | Firestore order trigger | `order.artistId` | Accepted/declined/cancelled | Artist order details |
| Message sent | Sender creates message document | Receiver | `notifyMessageRecipient` on `messages/{messageId}` | `message.receiverId`, client/artist role | New message | Message thread |
| Listing approved | Admin approval callable | Listing artist | `moderateMarketplaceListing` + push trigger | Resolved `artistId`/`userId`, artist role | Service/Ticket approved | Artist service/ticket tab |
| Listing removed | Admin removal callable | Listing artist | `moderateMarketplaceListing` + push trigger | Resolved `artistId`/`userId`, artist role | Service/Ticket removed | Artist service/ticket tab |
| Admin announcement | Admin publishes campaign | All clients/artists or selected IDs | `publishAdminAnnouncement`, `processAdminAnnouncement` | Role query or selected user IDs | Announcement title/body | Announcement page |
| New customer | User profile is created | Admin users | `notifyAdminsAboutNewCustomers` | Users with `role: admin` | New customer/artist | Admin Users |
| New sale/transaction | Transaction created | Admin users | `notifyAdminsAboutNewSales` | Users with `role: admin` | New sale | Admin Financial |
| New listing | Artist subcollection service created | Admin users | `notifyAdminsAboutNewServices` | Users with `role: admin` | New listing | Admin Services |
| New order (admin event) | Order trigger | Admin users | `notifyAdminsAboutNewOrders` | Users with `role: admin` | New order | Admin Dashboard |
| Individual admin notification | Admin HTTP endpoint | One client/artist | `sendNotification` | Explicit `userId` validated against role | Admin title/body | Currently no type-specific route; history only |

## End-to-End Findings

- Expo token is stored privately under `users/{uid}/private/pushToken`.
- Legacy `expoPushToken` fields are removed during registration.
- Registration is skipped on web, Expo Go/unavailable native modules, and non-physical devices.
- Android channel `default` is configured.
- Foreground notification presentation is configured.
- Tap responses are handled after cold start and while mounted.
- In-app notification history and receipt records are created by backend triggers.
- Expo tickets are recorded and receipts are checked every 15 minutes.
- `DeviceNotRegistered` and invalid receipt tokens are cleaned up.
- Dedupe IDs exist for orders, announcements, messages, service moderation, and admin events.
- Notification routing is role/recipient-aware and covered by 22 routing-related tests.

## Remaining Gaps

- No staged live Expo ticket or receipt payload was available.
- Physical iOS and Android device delivery was not executed.
- iOS entitlements/APNs build evidence is absent from the workspace.
- Android production signing/Firebase configuration is not proven.
- No automated screenshot/evidence capture exists for foreground, background, and terminated state.
- Individual admin notifications do not contain a role-specific `adminEventType` and therefore do not route to a module-specific screen; this is intentionally documented as a history-only event.

## Physical-Device Acceptance Matrix

1. Install a production-equivalent staging build.
2. Grant notification permission on iOS and Android.
3. Confirm private push token creation and role in Firestore.
4. Trigger one order, message, announcement, moderation, and admin event.
5. Capture Expo ticket and receipt records.
6. Repeat foreground, background, and terminated-app taps.
7. Confirm exact role-aware destination and read state.
8. Repeat after logout/login and token refresh.

