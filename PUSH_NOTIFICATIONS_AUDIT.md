# Native Push Notification Audit

Audit date: 2026-12-17

## Executive result

**Native push delivery is implemented, but end-to-end operation on physical iOS and Android devices is not proven.**

The repository contains an Expo push-token registration path, Cloud Function delivery, Expo ticket/receipt tracking, foreground presentation handling, and notification-tap routing. It does not contain enough runtime or build evidence to conclude that notifications are working:

- Android native configuration exists, but there is no production-release build evidence.
- No iOS native project or iOS entitlements/build evidence exists in the workspace.
- No shared browser pages or pasted browser/build/API payload was actually available in the attachment context.
- No physical-device test matrix, permission screenshots, Expo ticket/receipt records, APNs credential evidence, or FCM credential evidence was available.
- The repository's receipt checker proves only that Expo reported a provider receipt status; `delivered_to_provider` does not prove that an iOS or Android device displayed the notification.

## Evidence provenance

### Repository evidence that was verified

- Expo notification dependencies and plugins are declared in [package.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/package.json) and [app.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app.json).
- EAS project ID `1669d075-25ea-4182-9a6d-35aae69b5c31` is configured in [app.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app.json).
- Android package `com.jonass7896.InEvent` and Android notification build configuration exist in [app.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app.json), [AndroidManifest.xml](/C:/Users/younesstalha/Desktop/inevents-last-version--master/android/app/src/main/AndroidManifest.xml), and [build.gradle](/C:/Users/younesstalha/Desktop/inevents-last-version--master/android/app/build.gradle).
- iOS bundle ID `com.ios.inevent` and GoogleService-Info.plist configuration are declared in [app.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app.json) and [GoogleService-Info.plist](/C:/Users/younesstalha/Desktop/inevents-last-version--master/rules/GoogleService-Info.plist).
- The custom Android native project is present. No `ios/` directory or iOS entitlements file was found in the workspace.

### Attached Browser Pages / pasted text

The attachment reported that no browser pages were shared and supplied no accessible pasted runtime text. Therefore, this audit makes no claim from browser screenshots, browser console output, Expo push API responses, Firebase records, build logs, or deployment results that were not present in the workspace.

Existing repository files such as `tsc-results.txt` and `PRODUCTION_QA_REPORT.md` are source evidence, not evidence of a live push test.

## Configuration findings

### Shared EAS/Expo configuration

- The app is named InEvent and declares scheme `inevent`.
- Expo Notifications is a configured plugin.
- The app uses Expo SDK 58-era dependencies, including `expo-notifications` in [package.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/package.json).
- EAS notification prompts are disabled in [eas.json](/C:/Users/younesstalha/Desktop/inevents-last-version--master/eas.json).
- The app explicitly requires a native build: [notificationAvailability.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/services/notificationAvailability.ts) rejects Expo Go and web.

**Proves:** configuration intends to use native Expo push notifications in iOS/Android development or store builds.

**Does not prove:** that an Expo project credential, APNs key/certificate, FCM service credentials, or a matching production build has been configured.

### Android

- `android.permission.POST_NOTIFICATIONS` is declared in [AndroidManifest.xml](/C:/Users/younesstalha/Desktop/inevents-last-version--master/android/app/src/main/AndroidManifest.xml).
- The app package and Google Services file are configured.
- A default Android notification channel named `default` is created with maximum importance in [pushNotifications.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/services/pushNotifications.ts).
- The Android native project includes Google Services and the app plugin applies `google-services`.
- `android/app/build.gradle` currently signs release builds with the debug keystore by default. This is unsuitable for a production Play release unless overridden externally.

**Proves:** an Android native build has notification permission/channel/build hooks and Google Services integration points.

**Does not prove:** FCM delivery works, Google Play services is available on the test device, the channel is enabled, OS/app notifications are enabled, or a production package is signed correctly.

### iOS

- iOS bundle ID `com.ios.inevent` and GoogleService-Info.plist are declared.
- No `ios/` project directory or `.entitlements` file was found.
- No iOS build artifact or APNs signing evidence was found.

**Proves:** only source-level iOS configuration intent.

**Does not prove:** Push Notifications capability/entitlements, APNs key registration, provisioning profile support, Expo credentials, or a working iOS archive/build.

## Token registration

[pushNotifications.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/services/pushNotifications.ts):

- runs only on iOS/Android;
- rejects simulators/emulators;
- rejects Expo Go and unavailable native modules;
- requires the Firebase-authenticated UID to match the user profile;
- requests notification permission;
- creates the Android channel;
- obtains an Expo push token using the EAS project ID;
- writes the token to `users/{uid}/private/pushToken`;
- removes legacy `users/{uid}.expoPushToken` fields.

[AuthContext.tsx](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/context/AuthContext.tsx) calls registration when a user exists, listens for token changes, and retries while AppState becomes active.

Logout/account-switch code removes the private token.

**Proves:** the app has a complete token lifecycle implementation.

**Does not prove:** a physical device obtained a token, Firestore write succeeded in production, or the recipient token belongs to the intended installed build.

## Delivery implementation

Cloud Functions send notification payloads through `https://exp.host/--/api/v2/push/send` in [functions/index.js](/C:/Users/younesstalha/Desktop/inevents-last-version--master/functions/index.js).

The server:

- validates an Expo/Exponent push-token shape;
- sends title, body, and structured `data`;
- sets `priority: high` and `sound: default`;
- treats an Expo ticket `status: ok` as accepted;
- saves a ticket ID in `pushNotificationReceipts`;
- checks receipts every 15 minutes;
- maps receipt outcomes to `delivered_to_provider`, `invalid_token`, `delivery_error`, or `receipt_expired`;
- removes `DeviceNotRegistered` tokens.

**Proves:** Cloud Functions can accept a valid Expo token and submit a correctly shaped request to Expo; the code records provider-level outcomes.

**Does not prove:** that Expo reaches APNs/FCM, APNs/FCM reaches the device, OS settings permit display, the app is installed in the tested app state, or the notification was visible.

## Foreground behavior

[pushNotifications.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/services/pushNotifications.ts) sets Expo's notification handler to show an alert/banner, play sound, and set a badge when foreground notifications arrive.

**Proves:** code requests foreground presentation for native notifications.

**Does not prove:** the handler executed on a real device or that OS notification permission remains granted.

## Background and terminated-app behavior

No JavaScript foreground-only handler is required for system delivery in background or terminated states. Expo/OS handling depends on a valid native push pipeline and notification permissions.

[app/_layout.tsx](/C:/Users/younesstalha/Desktop/inevents-last-version--master/app/_layout.tsx) registers a response listener and calls `getLastNotificationResponseAsync()`. This is how taps are handled after cold start or while the app is mounted.

**Proves:** tap handling is prepared for foreground, background, and cold-start response paths.

**Does not prove:** the notification was delivered in background/terminated state or that the tap response survived the real OS launch sequence.

## Notification tap navigation

The root layout marks the notification read, validates notification data, and routes to:

- order details;
- announcements;
- messages;
- service/ticket status;
- admin screens.

Routing validation is implemented in [orderNotificationRouting.ts](/C:/Users/younesstalha/Desktop/inevents-last-version--master/src/services/orderNotificationRouting.ts). Focused tests passed for order, admin, announcement, message, and service-status routes.

**Proves:** valid payloads have role/recipient-aware navigation logic and reject malformed or mismatched destinations.

**Does not prove:** real-tap tests passed on iOS or Android in foreground, background, and terminated states.

## Device-state verdict matrix

| Capability | Code evidence | Runtime evidence | Result |
|---|---|---|---|
| Android token registration | Present | Missing | Not proven |
| iOS token registration | Present | Missing | Not proven |
| Expo/API ticket accepted | Present | Missing | Not proven end-to-end |
| Android foreground display | Handler/channel present | Missing physical-device test | Not proven |
| iOS foreground display | Handler present | Missing build/device test | Not proven |
| Android background delivery | Platform/config hooks present | Missing physical-device test | Not proven |
| iOS background delivery | Source-level intent only | Missing entitlements/build/device test | Not proven |
| Android terminated delivery | Response listener present | Missing physical-device test | Not proven |
| iOS terminated delivery | Response listener present | Missing entitlements/build/device test | Not proven |
| Notification tap navigation | Implemented and 22 routing tests passed | Missing tap test matrix | Implementation proven; physical behavior not proven |

## Cross-checked claims

### The app can generate Expo push tokens

**Claim status: Implemented, runtime unproven.** The code obtains `getExpoPushTokenAsync()` and stores it in Firestore, but only on a physical iOS/Android build with native modules and notification permission.

### The server sends notifications

**Claim status: Implemented, runtime unproven.** Cloud Functions call the Expo Push API and track tickets/receipts. No actual HTTP response or Firestore receipt was attached.

### Expo accepts notifications

**Claim status: Cannot be verified.** An acceptance result requires an Expo ticket response or `pushDeliveryStatus: accepted`/`delivered_to_provider` in live data. Neither was available.

### The phone displays notifications

**Claim status: Not proven.** Neither Expo acceptance nor receipt status proves final OS display.

### Taps navigate correctly

**Claim status: Routing implementation is verified.** Unit tests pass, but real notification payloads and OS cold-start/foreground taps must be tested on both platforms.

## Validation performed

- 22 notification routing and Cloud Function tests passed.
- No application code or configuration was modified during this audit.
- A repository status check confirmed pre-existing modified/untracked files; notification audit changes are documentation-only.
- The existing Android native project is present, but no iOS native project or native release output was found.
- No live Firebase, Expo, EAS, APNs, FCM, App Store, or Play Store evidence was available.

## Missing information required to determine whether notifications work

1. A live EAS build identifier and build platform (development/preview/production).
2. Confirmation that the build installed on the test phone is a native development/store build, not Expo Go or web.
3. Device OS/app notification permission status for at least one iOS and one Android physical device.
4. Real `users/{uid}/private/pushToken` documents or safely redacted token metadata.
5. Expo ticket response for a test send, including ticket ID and status.
6. Expo receipt response showing provider result, especially `delivered_to_provider`, `invalid_token`, or an APNs/FCM error.
7. Firestore `pushDeliveryStatus`, receipt status, and notification payload for the test.
8. iOS signing evidence: Push Notifications capability, entitlements, provisioning profile, APNs key/certificate, and Expo credentials.
9. Android evidence: FCM configuration for the production package, Google Play services, package signing, channel state, and FCM registration.
10. Device logs from foreground, background, and terminated send/tap tests.
11. Physical-device screenshots or timestamps for:
   - foreground banner;
   - background system notification;
   - terminated-app delivery;
   - tap navigation to the correct screen;
   - read-state update.
12. Cloud Function deployment logs or deployment status for the exact notification implementation.

## Recommended final acceptance test

Run one sender and one recipient on each platform:

1. Install a production-equivalent native build.
2. Grant notification permission.
3. Log in and verify a private push token is stored.
4. Send an order or announcement notification.
5. Capture the Expo ticket and receipt.
6. Repeat delivery in foreground, background, and terminated state.
7. Tap each notification and verify the correct destination and read-state update.
8. Repeat once after app relaunch and once after token refresh/logout/login.
