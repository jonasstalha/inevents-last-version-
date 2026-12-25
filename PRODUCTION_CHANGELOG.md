# InEvent Production Changelog

Validation date: 2026-12-19

## Phase 3

- Added centralized top-level Admin service querying with legacy collection-group fallback.
- Added cursor/filter/sorting support for top-level service pages.
- Added nested-to-top-level service mirror Cloud Function.
- Updated listing moderation to prefer nested sources and synchronize/delete top-level mirrors.
- Added repeated-removal idempotency.
- Added Client/Artist order notification transition matrix tests.
- Fixed all existing TypeScript diagnostics.
- Added ESLint 9 and Expo flat config dependencies.
- Updated Expo SDK-compatible native package patches.
- Added fair 10/100/1,000/10,000 emulator benchmarks.
- Added composite service filter indexes.
