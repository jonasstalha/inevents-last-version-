# InEvent Native Push Notifications: Runtime Test Plan

Date: 2026-12-17

## Safety gate and current project facts

This plan is read-only until you explicitly choose an environment for a test. **Do not run a send against production under the current constraints.** The checked-in app config points to Firebase project `inevents-2fe56`, and:

- Signing in on a native build invokes push registration and writes `users/{uid}/private/pushToken`.
- Sending a test through the existing Admin UI writes `users/{recipientUid}/notifications/{notificationId}`, creates a push receipt document, and sends a real push.
- Order-triggered pushes depend on writes to real order records. Do not edit/create a production order for testing.

Thus token registration or an Admin self-send against the configured project would modify production data. No staging project/config was found in the repository. First verify whether an already-existing staging Firebase/EAS build is available with the read-only commands below. If not, stop before login/send; arranging a staging environment or authorizing a narrowly scoped production test is a separate decision.

The repo has a working Android native project. No `ios/` project or iOS entitlements file was found. A physical iPhone still requires an installed, correctly provisioned iOS build with Push Notifications capability/APNs support.

## Verified implementation contract

### Token registration path

`src/context/AuthContext.tsx` calls `registerPushTokenForUser(uid)` after a user is present, on AppState returning to active, and after native push-token refresh events. `src/services/notificationAvailability.ts` skips web and Expo Go; `src/services/pushNotifications.ts` also skips simulators and requires granted notification permission.

For each physical phone, the expected Firestore path is:

```text
users/{Firebase Auth UID}/private/pushToken
```

Expected fields:

```text
token: "ExponentPushToken[...]" or "ExpoPushToken[...]"
updatedAt: Firestore server timestamp
```

Do not paste or screenshot the full token into tickets/chat. Treat it as sensitive routing data. A successful registration also removes the legacy fields `users/{uid}.expoPushToken` and `users/{uid}.pushTokenUpdatedAt` if present.

### Existing safe single-recipient send path

`src/components/admin/AdminPanel.tsx` sends a `POST` to the configured Cloud Function base URL plus `/sendNotification`, with a Firebase ID token and this request body:

```json
{
  "type": "admin",
  "userId": "<recipient Firebase Auth UID>",
  "title": "Admin Notification",
  "body": "Hello <name>, you have a new notification from admin."
}
```

The exact configured base URL is `https://us-central1-inevents-2fe56.cloudfunctions.net`; the function is `sendNotification`. The endpoint accepts only verified Firebase ID tokens. For `type: "admin"`, the caller must be an authorized admin (`users/{callerUid}.role == "admin"`, an admin claim, or the verified `admin@inevents.com` address). The recipient can be the admin's own UID. The existing Admin UI's single-recipient action is preferable to a handcrafted request because it obtains the Firebase ID token from the signed-in session and handles errors.

The Admin UI bulk-send action is **out of scope and must not be used**. An ordinary client/artist cannot use the Admin send path. Do not use the `type: "order"` variant as a test send: this endpoint validates a real order and returns `delegated: true`; actual delivery is performed by the order Firestore trigger after eligible order state changes.

For an authorized self-send, the backend creates:

```text
users/{adminUid}/notifications/{generatedNotificationId}
```

with `recipientId`, `title`, `body`, `type: "admin"`, `isRead: false`, `createdAt`, and `pushDeliveryStatus: "pending"`; later it adds `pushAcceptedAt` and changes delivery status. This is a persistent production write if the production project is used.

### Expo ticket/receipt lifecycle

The backend sends to Expo at `https://exp.host/--/api/v2/push/send` with `sound: "default"`, notification title/body/data, and `priority: "high"`.

On successful Expo ticket response:

1. `sendNotification` returns HTTP 200 JSON `{ "success": true, "provider": "expo" }`; it does **not** return the ticket ID.
2. The notification record is marked `pushDeliveryStatus: "accepted"` and gets `pushAcceptedAt`.
3. If Expo returned a ticket ID, the backend writes:

```text
pushNotificationReceipts/{Expo ticket ID}
```

Fields: `recipientId`, `notificationId`, `tokenHash` (SHA-256, not the raw device token), `status: "pending"`, `createdAt`, and `nextCheckAt`.

4. `checkExpoPushReceipts` runs every 15 minutes in `europe-west1`. It queries receipts due for checking, calls Expo's receipt API, updates the notification with a receipt outcome, then deletes the receipt document. The checker may retry a missing receipt for up to 24 hours, scheduling another check after 15 minutes.

After processing, inspect the notification record for `pushDeliveryStatus`, `pushReceiptProcessedAt`, and optional `pushReceiptErrorCode`. A receipt status `ok` is recorded as `delivered_to_provider`; this is **not proof** that the OS displayed the notification. `DeviceNotRegistered` becomes `invalid_token` and the matching stored token is removed. Other provider errors become `delivery_error`; missing receipts that age out become `receipt_expired`.

There is no code path that persists the complete raw Expo ticket response or retains processed receipt documents. Capture the receipt document ID and fields promptly while status is `pending`. If the scheduled checker has already deleted it, the notification record and function logs are the remaining evidence; the ticket ID may no longer be recoverable.

## Phase 1: read-only environment and deployment checks

Run these commands from the repository root in PowerShell. They inspect account/project/build/deployment state; they do not build, deploy, or send notifications. If the CLI prompts to install, sign in, or select a project, do not accept unexpected changes; sign-in is required for cloud status queries.

```powershell
npx eas-cli@latest whoami
npx eas-cli@latest project:info
npx eas-cli@latest build:list --platform ios --limit 10
npx eas-cli@latest build:list --platform android --limit 10
npx firebase-tools projects:list
npx firebase-tools functions:list --project inevents-2fe56
npx firebase-tools functions:log --only sendNotification --project inevents-2fe56
npx firebase-tools functions:log --only notifyOrderParticipants,checkExpoPushReceipts --project inevents-2fe56
```

Record:

- EAS account, project ID, build profile, build platform, build status, build ID, and creation time.
- Whether a build is development, preview, or production. A development client is still a native app; Expo Go is explicitly unsupported.
- Firebase project ID and whether it is production or a separately configured staging project.
- Whether deployed functions include `sendNotification`, `notifyOrderParticipants`, and `checkExpoPushReceipts`; note that `notifyOrderParticipants` and `checkExpoPushReceipts` are in `europe-west1`, while `sendNotification` uses the default region (`us-central1`).

Do not run any `eas build`, `eas submit`, `firebase deploy`, or `firebase functions:delete` command for this plan.

### Credential verification without revealing secrets

Use the Expo/EAS dashboard for the exact project ID above (or the verified staging project): inspect **Project > Credentials** for iOS and Android.

- iOS: confirm a Push Notifications capability/APNs key or certificate is associated with the app/bundle ID, and note only credential type, key ID/team ID if shown, and status/expiry. Do not download the `.p8`, copy private key material, or share screenshots containing secrets.
- Android: confirm the project has the required FCM v1 service-account credential/connection and note only configured/missing status and non-secret account/project metadata. Never reveal or download service-account private keys.
- Check the app identifiers match `com.ios.inevent` (iOS) and `com.jonass7896.InEvent` (Android) and the EAS project ID matches `1669d075-25ea-4182-9a6d-35aae69b5c31`, or document a verified staging equivalent.
- `GoogleService-Info.plist` and `google-services.json` are client Firebase configuration; their presence alone does not establish APNs or server-side FCM credentials.
- Do not use `firebase functions:secrets:access`, print environment variables, or paste tokens/keys into a terminal transcript to “verify” credentials.

## Phase 2: per-platform token registration

Perform this phase only on a build that is confirmed to use a non-production test project, unless production writes have been separately authorized.

Repeat these steps independently for the physical iPhone and Android phone:

1. Install the native EAS build under test (not Expo Go or web). Confirm the app's package/bundle ID and build ID.
2. Ensure OS notification permission is allowed for InEvent. On Android 13+, approve the runtime notification permission. On iOS, allow notifications in the system prompt/Settings.
3. Sign in with the designated test Firebase account. Registration runs from the authenticated-user lifecycle. Wait for the app to become active and for Firestore sync to complete.
4. In Firebase Console > Firestore Database, open `users/{that account's UID}/private/pushToken`.
5. Verify `token` has Expo token shape (`ExponentPushToken[...]` or `ExpoPushToken[...]`) and `updatedAt` is recent. Do not copy the full token. Confirm there is no stale legacy token on `users/{uid}` if applicable.
6. If absent, inspect the app/device logs for `[native-diag] push:*` entries and these explicit outcomes:
   - `push:get-permissions:complete` / `push:request-permissions:complete` with `granted: true`;
   - `push:get-expo-token:complete`;
   - `[push] Push token registered for user: ...`.
   Failure indicators include native module unavailable, simulator skip, permission denied, missing EAS project ID, Firestore permission/network errors, or `[push] Failed to register push token`.
7. Record only token presence, token prefix/type, and a locally computed short hash if correlation is needed; do not record the full token in the plan.

## Phase 3: one test send

### Required environment

Use a staging/test Firebase project and a test admin account plus a test recipient account on the physical phone. Confirm both the installed build and its Firebase configuration target that same non-production project. The checked-in app config currently targets production; do not proceed against it under the no-production-data/no-real-user-send constraint.

### Exact trigger

1. Sign in to the staging build as an authorized test admin.
2. Open the Admin panel's existing users list, locate **only the same test account that is signed in on the test phone**, and invoke its single-recipient notification action. Do not select multiple users or use bulk-send.
3. Use a unique title such as `Push QA <UTC timestamp>` and a harmless body such as `Single-device runtime verification.` Keep within backend limits: title at most 100 characters and body at most 500 characters.
4. The UI should report **Accepted by Expo** only if the backend returned HTTP 200. This means the Expo push service accepted the request; it is not proof of device delivery.
5. If the recipient user is not an authorized admin, an authorized test admin must use the single-recipient action and select the test account. The regular account cannot self-send through this endpoint.

Do not construct a production `curl` request or reuse an ID token in shell history. The request contract is documented above for audit purposes; the in-app admin flow is the actual existing client implementation.

### Firestore records to inspect

Immediately after the UI reports acceptance, in the same project:

1. Open `users/{testUid}/notifications`; locate the fresh document by timestamp/title.
2. Verify `recipientId == testUid`, `type == "admin"`, `isRead == false`, recent `createdAt`, and then `pushDeliveryStatus`. `accepted` means Expo returned an accepted ticket.
3. Query the top-level `pushNotificationReceipts` collection for a new `recipientId == testUid` record and matching `notificationId`. The document ID is the Expo ticket ID. Verify `status == "pending"`, recent `createdAt`/`nextCheckAt`, and matching `tokenHash` only if comparing hashes. Do not try to reverse or expose `tokenHash`.
4. Record the ticket document ID and timestamps in a restricted test log. The checker deletes this receipt document when it processes the receipt.
5. After the next scheduled check, reload the notification record. Expected provider-level status is `delivered_to_provider` for Expo receipt `ok`, or an explicit error status/code. `accepted` alone does not prove a receipt was fetched.

### Optional direct Expo receipt lookup

If the pending receipt document still exists, its Firestore document ID can be queried directly. This contacts Expo's receipt API but does not send a new notification or modify Firebase:

```powershell
$ticketId = '<Firestore pushNotificationReceipts document ID>'
$body = @{ ids = @($ticketId) } | ConvertTo-Json -Compress
Invoke-RestMethod -Method Post `
  -Uri 'https://exp.host/--/api/v2/push/getReceipts' `
  -ContentType 'application/json' `
  -Body $body
```

Interpret `data[<ticketId>].status`:

- `ok`: Expo reports provider-level delivery; it does not confirm OS presentation.
- `error`: inspect `details.error`/`details` for provider failure, such as an unregistered device or credential issue.
- Missing receipt: it may not be ready yet. The app schedules its first lookup after 15 minutes. Retry later; a missing receipt is not a successful delivery.

There is no backend endpoint in this project to retrieve a past ticket response by ID. The backend stores the ticket ID as the receipt document ID and later removes that document after receipt processing.

## Phase 4: app-state delivery matrix

Use a fresh single-recipient notification for each row so each delivery has a clear timestamp and notification record. Send only to the test account/device. First verify one foreground send, then repeat separately for background and terminated state.

### Foreground

1. Open InEvent and keep it visible on screen, logged into the test recipient.
2. Send one single-recipient test from the staging Admin panel.
3. Verify a banner/alert and sound behavior according to device settings. The app's Expo foreground handler requests alert/banner/list presentation, sound, and badge.
4. Verify the app remains usable and record device time, notification record ID, receipt result, and whether the banner appeared.

### Background

1. Open the app and confirm the test account is signed in and token registration is current.
2. Send InEvent to the background (Home gesture/button); do not force-stop it.
3. Send a new single-recipient test.
4. Verify the OS notification appears while the app is backgrounded. Do not tap it until delivery appearance is recorded.

### Terminated app

1. Reopen InEvent, verify signed-in state/token, then terminate it using the OS app switcher (iOS swipe away; Android remove from Recents). Do not use Android Settings **Force stop** for the standard terminated test; force-stop can block FCM delivery until the app is manually reopened.
2. Send a new single-recipient test.
3. Verify the OS notification appears while the app process is terminated.
4. Tap it once and record cold-start destination, read state, and any startup/log errors.

Repeat the app-state matrix for iPhone and Android separately. A failure only in one state should be recorded against that platform/state, not generalized to all push delivery.

## Phase 5: tap navigation and read-state checks

The existing Admin self-send has a known limitation: the backend's push data contains `notificationId` and `recipientId`, but no supported `type` route. `app/_layout.tsx` marks a valid notification ID read on tap, then has no generic route for `type: "admin"`. Thus:

- **Expected for the Admin self-test:** tapping should mark the notification read, but it does not have a configured destination screen.
- Do not mark the Admin self-test as a tap-navigation pass just because the app opens.
- Order, announcement, message, service-status, and admin-event navigation require their own recognized payload fields and route logic in `src/services/orderNotificationRouting.ts` and `app/_layout.tsx`.
- Do not create/update production business records to generate these payloads. To verify those navigation cases without production writes, use an existing staging environment and controlled test records or a separately approved test fixture.

For the Admin self-test's read-state check:

1. Before tapping, note the matching Firestore record path and confirm `isRead == false`.
2. Tap the OS notification while the app is backgrounded, then repeat with the app terminated.
3. In Firestore, refresh `users/{testUid}/notifications/{notificationId}` and verify `isRead == true`.
4. This update is performed by `app/_layout.tsx` and is limited by Firestore rules to the authenticated user's `isRead` field.
5. If the UI opens but `isRead` remains false, capture client logs for `[notifications] failed marking tapped notification read` and verify the signed-in UID matches `recipientId`.

For a route-specific notification, verify the expected destination and route parameters match the payload:

| Payload family | Required route data | Expected route |
|---|---|---|
| Order | `type: new_order` or `order_status`, valid `orderId`, compatible recipient/role | Artist order details or client order detail |
| Announcement | `type: announcement`, valid `announcementId`, `notificationId`, matching recipient | `/announcement` |
| Message | `type: message`, valid `messageId`, `senderId`, and matching `recipientId` | `/message/{messageId}` |
| Service status | `type: service_status`, valid status/item type, matching artist/recipient | Artist platform service/ticket tab |
| Admin event | `type: admin_event`, supported `adminEventType`, admin recipient | Admin dashboard/users/financial/services |

The generic Admin-panel push is not any of these route families.

## Phase 6: exact logs and failure interpretation

### Cloud Functions logs

From the repository root:

```powershell
npx firebase-tools functions:log --only sendNotification --project inevents-2fe56
npx firebase-tools functions:log --only checkExpoPushReceipts --project inevents-2fe56
npx firebase-tools functions:log --only notifyOrderParticipants --project inevents-2fe56
```

Use the verified staging project ID in place of `inevents-2fe56` when testing staging. The first command is relevant for the Admin test-send; the second for receipt processing. The order trigger is not used by the Admin test send. In Firebase Console, also inspect **Functions > Logs** for the same project/functions and a narrow time window.

Interpret:

- `Missing Firebase ID token`, `Invalid or expired Firebase ID token`: request/authentication failed before push send.
- `Only admins may send admin notifications`: caller role/claim/email does not meet the server authorization check.
- `Recipient has no valid Expo push token` / HTTP 409: token is absent or invalid; inspect the exact private token document and registration logs.
- Expo API rejection or HTTP 502: inspect returned `code`/`details` and Cloud Function error logs. Do not publish raw tokens or full request headers.
- HTTP 200 plus `pushDeliveryStatus: accepted`: Expo accepted a push ticket; device display remains unproven.
- `delivered_to_provider`: receipt endpoint returned provider `ok`; still not proof of display.
- `invalid_token` / `DeviceNotRegistered`: stale/unregistered device token; backend removes matching token.
- `delivery_error` with `pushReceiptErrorCode`: provider reported an error; check APNs/FCM setup and build identity.
- `receipt_expired`: no receipt was available within the backend's 24-hour check window; not a pass.
- No matching logs: verify project ID, function deployment, region, time window, and that the UI request was actually made.

### Client/device logs

Collect a narrow log window around registration, send, and tap. Search the app/device console for:

```text
[native-diag] push:
[push] Push token registered
[push] Failed to register push token
[native-diag] root:
[notifications] Notification response handling
[notifications] failed marking tapped notification read
```

The code logs lifecycle boundaries but does not log the raw Expo token or raw Expo ticket. Preserve that privacy property when sharing logs.

## Phase 7: final checklist

Record `PASS`, `FAIL`, or `NOT TESTED` plus build ID, test project ID, device/OS version, timestamp, and evidence reference. Never place full tokens, APNs keys, service-account JSON, Firebase ID tokens, or authorization headers in the evidence.

| Check | iPhone | Android | Evidence/notes |
|---|---|---|---|
| Confirmed non-production Firebase project | NOT TESTED | NOT TESTED | |
| EAS account/project ID and installed build ID recorded | NOT TESTED | NOT TESTED | |
| Correct bundle/package ID verified | NOT TESTED | NOT TESTED | |
| APNs/FCM credential status verified without secret exposure | NOT TESTED | NOT TESTED | |
| Native app installed (not Expo Go/web) | NOT TESTED | NOT TESTED | |
| OS notification permission granted | NOT TESTED | NOT TESTED | |
| Token registration logs show successful path | NOT TESTED | NOT TESTED | |
| `users/{uid}/private/pushToken` exists with recent `updatedAt` | NOT TESTED | NOT TESTED | |
| One self-targeted staging push accepted by Expo | NOT TESTED | NOT TESTED | |
| Notification history record created with expected recipient/status | NOT TESTED | NOT TESTED | |
| Expo ticket ID/receipt observed before receipt cleanup | NOT TESTED | NOT TESTED | |
| Expo receipt outcome interpreted correctly | NOT TESTED | NOT TESTED | |
| Foreground display | NOT TESTED | NOT TESTED | |
| Background display | NOT TESTED | NOT TESTED | |
| Terminated-app display (not Android force-stop) | NOT TESTED | NOT TESTED | |
| Notification tap launches/returns to app | NOT TESTED | NOT TESTED | |
| Admin self-test `isRead` changes false -> true on tap | NOT TESTED | NOT TESTED | |
| Route-specific tap navigation tested with staging fixture | NOT TESTED | NOT TESTED | |
| No production data changed or real users notified | PASS | PASS | No runtime test performed by this plan |

## What to do first

**First, run the read-only EAS/Firebase status commands in Phase 1 and identify an already-existing staging build and matching staging backend. Do not sign into the currently configured production app or tap Send yet:** token registration itself writes to Firestore, and an Admin self-send writes notification/receipt records and sends a real push.

Once a matching staging environment is confirmed, the first single-notification test is: install that staging build on one phone, sign in as the designated test account, verify its private push-token document, then (if that account has Admin authorization) use the Admin panel's single-recipient action to send one uniquely titled notification to that same UID only. If the test account is not an admin, an authorized staging admin must perform that single-recipient action. If no staging environment exists, stop here; proceeding requires either staging setup or explicit approval for the specific production writes and self-send.
