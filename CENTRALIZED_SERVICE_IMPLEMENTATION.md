# Centralized Admin Service Implementation

Validation date: 2026-12-19

## Implementation

[fetchAllServices.ts](src/firebase/fetchAllServices.ts) now:

- Queries the top-level `services` collection first.
- Orders by `createdAt` descending.
- Applies a bounded page size.
- Uses collection-group fallback for nested legacy services only when the top-level page is incomplete.
- Deduplicates by `${artistId}:${serviceId}`.
- Preserves nested-only records and their source path.
- Exposes `fetchAdminServicesPage` with cursor, status, category, and artist filters.

## Firestore Mirror

[functions/index.js](functions/index.js) contains `syncAdminServiceMirror`:

- Mirrors nested `users/{artistId}/services/{serviceId}` writes to top-level `services/{serviceId}`.
- Adds `sourceNestedPath`, `artistId`, `userId`, and mirror metadata.
- Deletes the top-level mirror only when it belongs to the removed nested source.

## Moderation Consistency

[serviceModeration.js](functions/serviceModeration.js) now:

- Prefers the nested listing when `artistId` is supplied.
- Falls back to top-level listings.
- Updates/deletes both nested and top-level representations.
- Returns an idempotent unchanged result for repeated removal.

## Legacy Compatibility

- Nested-only records remain readable through collection-group fallback.
- Duplicate nested/top-level records are merged by service owner and service ID.
- Legacy data is not deleted automatically.
- Existing nested Artist and Client access remains unchanged.
