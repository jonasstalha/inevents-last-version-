# Staging Validation

Validation date: 2026-12-19

## Environment Verdict

**Isolated local emulator validation: passed.**  
**Remote staging validation: not available.**

The repository has no dedicated Firebase staging project or Expo staging profile. The Firebase CLI active project is `inevents-2fe56`; no remote deployment was attempted.

## Isolation Evidence

- Firebase CLI project: `inevents-2fe56`.
- Emulator project: `demo-in-events-staging`.
- Emulator services: Auth `9099`, Firestore `8080`, Functions `5001`, UI `4000`.
- App emulator connections are opt-in through `EXPO_PUBLIC_USE_EMULATORS=true` and `__DEV__`.
- Default app builds do not enable emulator connections.
- JDK 21 was installed and verified for Emulator Suite.
- No remote Firebase deploy was run.
- No production data or configuration was modified.

## Emulator Configuration

The emulator configuration is in [firebase.json](firebase.json). App connections are in [firebaseConfig.ts](src/firebase/firebaseConfig.ts).

The emulator suite loaded these Functions:

- `publishAdminAnnouncement`
- `processAdminAnnouncement`
- `deliverUserNotificationPush`
- `moderateMarketplaceListing`
- `notifyMessageRecipient`
- `notifyOrderParticipants`
- `notifyAdminsAboutNewCustomers`
- `notifyAdminsAboutNewSales`
- `notifyAdminsAboutNewServices`
- `deleteAdminUser`
- `manageAdminCoupon`

## Executed Emulator Validation

The final emulator script [emulatorValidation.js](scripts/dev/emulatorValidation.js) passed these stages:

- Admin, Artist, Client, and delete-target account creation.
- Server-authorized coupon create, pause, resume, and delete.
- Listing approve and remove.
- Client order creation and Artist status confirmation.
- Message creation.
- Admin announcement publication.
- Admin-authorized target account deletion.
- Bounded nested service read.

Final successful script output:

```text
projectId: demo-in-events-staging
couponId: jxtSMLad5vjQG34wPFC5
orderId: l30kmdg4cwTgBjt6UHF2
artistNotificationCount: 2
clientNotificationCount: 0
```

The emulator run also exposed and helped fix a Firebase Admin runtime API defect: legacy `admin.firestore.FieldValue`, `Timestamp`, and `FieldPath` references were replaced with imports from `firebase-admin/firestore`.

## Not Verified

- Remote staging project rules/functions deployment.
- Expo staging builds.
- iOS/Android native credentials.
- Physical notification delivery.
- Slow/offline physical network behavior.
- Production-size native UI timing.
- Expo ticket/receipt provider responses.

