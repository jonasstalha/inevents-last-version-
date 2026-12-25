# TypeScript and ESLint Fixes

Validation date: 2026-12-19

## TypeScript

Before Phase 3, the repository had React 19/Expo navigation, ref, StatusBar, and component prop mismatches.

Fixed:

- Removed unsupported `StatusBar.backgroundColor` and `translucent` props.
- Removed invalid `Stack.initialRouteName` prop usage.
- Removed an unused ScrollView ref mismatch.
- Updated view-shot ref typing.
- Added required Artist event service fields.
- Added valid ticket type, price, and quantity fields.
- Added required nested ticket fields.

Verification:

- `npx tsc --noEmit` passes.

## Expo Dependencies

Updated Expo SDK-compatible package patches:

- Expo
- Expo Blur
- Expo Notifications
- Expo Router
- React Native Worklets

Verification:

- `npx expo install --check` reports dependencies are up to date.
- Expo Doctor passed 19 of 20 checks.
- Remaining Expo Doctor check is the existing native-folder/CNG configuration distinction.

## ESLint

Added supported ESLint and Expo flat-config dependencies:

- ESLint 9
- `eslint-config-expo`

The version mismatch that prevented `expo lint` from loading is resolved.

`npm run lint` still reports existing React compiler/hook strictness findings across the repository. These are genuine code-quality findings rather than suppressed diagnostics. The largest categories are:

- Synchronous setState in effects.
- Ref access during render.
- Hook dependency and immutability findings.
- Existing unescaped text entities.

No rules are disabled globally.
