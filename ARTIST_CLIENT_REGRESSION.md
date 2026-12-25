# Artist and Client Regression

Validation date: 2026-12-19

## Emulator-Executed Regression

| Flow | Result |
|---|---|
| Client creates pending service order | Passed emulator rule validation |
| Artist confirms order | Passed emulator rule and status validation |
| Message from Client to Artist | Passed emulator document creation and trigger execution |
| Artist listing approval | Passed emulator callable workflow |
| Artist listing removal | Passed emulator callable workflow |
| Admin announcement to selected roles | Passed emulator callable publication |

## Notification Trigger Evidence

The emulator loaded and executed:

- `notifyOrderParticipants`
- `notifyMessageRecipient`
- `processAdminAnnouncement`
- `deliverUserNotificationPush`
- `notifyAdminsAboutNewServices`

The final workflow returned two Artist notification documents in the controlled sequence.

## Not Executed

- Physical client/artist counter-offer UI.
- Rejected, completed, cancelled, and counter-offer status transitions with real accounts.
- Native message screen tap navigation.
- Native announcement open and read-state update.
- Offline order creation and retry.
- Cross-device real-time consistency.
- Artist/Client logout/login on iOS/Android.

## Release Impact

No production or existing Artist/Client route implementation was modified during staging validation. Emulator fixes were limited to Firebase Functions API imports and opt-in emulator configuration.

