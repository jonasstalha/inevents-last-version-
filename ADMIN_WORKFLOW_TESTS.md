# Admin Workflow Tests

Validation date: 2026-12-19

## Emulator-Executed Workflows

| Workflow | Result | Evidence |
|---|---|---|
| Create server-authorized coupon | Passed | Emulator returned coupon ID `jxtSMLad5vjQG34wPFC5` |
| Pause coupon | Passed | Firestore document remained with `isActive: false` |
| Resume coupon | Passed | Firestore document remained with `isActive: true` |
| Delete coupon | Passed | Coupon document no longer existed |
| Approve listing | Passed | Moderation callable and nested listing status approved |
| Remove listing | Passed | Listing document no longer existed |
| Create order | Passed | Rule-valid order created in emulator |
| Confirm order | Passed | Rule-valid Artist status update persisted |
| Create message | Passed | Message document and trigger path executed |
| Publish announcement | Passed | Callable region corrected and publish returned successfully |
| Delete managed user | Passed | Callable returned success; profile and Auth deletion verified |
| Load bounded users/services | Passed | 300-artisan and 300-service limits executed |

## Authorization Evidence

- Admin coupon operations now use `manageAdminCoupon`.
- Admin listing operations use `moderateMarketplaceListing`.
- Admin user deletion uses `deleteAdminUser`.
- The coupon callable validates code, discount, usage limit, expiration, and Admin owner.
- The user deletion callable rejects self-deletion through that action.

## Source/Configuration Evidence

- [adminCouponService.ts](src/firebase/adminCouponService.ts)
- [functions/index.js](functions/index.js)
- [AdminPanel.tsx](src/components/admin/AdminPanel.tsx)
- [firestore.rules](rules/firestore.rules)

## Not Executed Remotely

- Create/edit through actual native Admin UI.
- Live Firebase staging reads/writes.
- Large staging datasets.
- Slow/offline session behavior.
- Live financial aggregation against real records.
- Native logout/login persistence.

