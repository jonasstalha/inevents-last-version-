# Remaining Defects

Validation date: 2026-12-19

## Defects Fixed and Verified

| Defect | Verification |
|---|---|
| Undefined Firebase Admin `FieldValue`, `Timestamp`, and `FieldPath` APIs | Emulator rerun passed; source references replaced |
| Direct Admin user deletion from the client | Server callable tested successfully in emulator |
| Direct coupon mutations | Server callable added and passed emulator create/pause/resume/delete |
| Listing removal bypassing moderation | Emulated approve/remove passed |
| Emulator suite and JDK 21 setup | Emulator suite reached ready state |
| Nested service centralization | Top-level query, legacy fallback, mirror, cursor, and indexes implemented |
| Client notification discrepancy | Root-cause isolated and direct emulator subcollection reads confirmed 15 Client / 11 Artist notifications |
| TypeScript diagnostics | `npx tsc --noEmit` passes |
| ESLint dependency mismatch | ESLint 9 and Expo flat config dependencies aligned |

## Remaining Blockers

| Defect/Blocker | Severity | Required Resolution |
|---|---|---|
| No dedicated remote staging Firebase project | P0 | Create staging project and explicitly verify project ID |
| No staging Expo/EAS profile | P0 | Configure staging build profile and environment variables |
| iOS push credentials and entitlements unavailable | P0 | Configure staging APNs and native build |
| Android push credentials/signing not proven | P0 | Configure staging FCM and release signing |
| Physical Expo ticket/receipt/device evidence missing | P0 | Execute iOS/Android device matrix |
| Full repository lint findings remain | P1 | Address React hook/ref and unescaped-text findings without suppressing rules |
| Offline/slow-network native behavior not tested | P1 | Run native network-condition matrix |
| Dashboard aggregation accuracy not validated against live data | P1 | Run controlled staging financial dataset |

## TypeScript Evidence

`npx tsc --noEmit` passes.
The remaining repository lint findings are separate hook/ref/entity findings, not TypeScript compilation failures.

## Push Evidence

No source change can prove final OS delivery. Physical-device tickets, receipts, screenshots, and tap navigation remain mandatory.
