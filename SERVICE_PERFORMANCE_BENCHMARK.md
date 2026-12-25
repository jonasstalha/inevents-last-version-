# Service Performance Benchmark

Validation date: 2026-12-19

## Benchmark Method

The benchmark script [emulatorPerformanceBenchmark.js](scripts/dev/emulatorPerformanceBenchmark.js) created controlled nested and centralized service collections in the local Firestore emulator.

Nested benchmark shape:

- `benchmarkUsers/{artistId}/benchmarkServices/{serviceId}`
- Artist query limited to 300.
- Each nested service query limited to 300.

Centralized benchmark shape:

- `benchmarkServices/{serviceId}`
- Centralized query limited to 300.

The benchmark measured Node-side elapsed time, returned document count, and estimated serialized payload bytes. Component render counts and native UI timings were not available.

## Results

| Requested documents | Central cold ms/docs/bytes | Central warm ms | Nested cold ms/artists/queries/docs/bytes | Nested warm ms |
|---|---|---|---|---|
| 10 | 35.7 / 10 / 1780 | 7.35 | 16.5 / 1 / 1 / 10 / 1827 | 27.61 |
| 100 | 46.75 / 100 / 17890 | 30.82 | 49.60 / 10 / 10 / 100 / 18351 | 39.12 |
| 1,000 | 76.08 / 300 / 54234 | 38.74 | 268.73 / 100 / 100 / 1000 / 185481 | 233.26 |
| 10,000 | 250.92 / 300 / 54824 | 287.79 | 2280.57 / 300 / 300 / 3000 / 562656 | 1943.90 |

## Interpretation

- Centralized loading is feasible for the existing top-level `services` and `tickets` collections.
- The nested shape becomes the dominant bottleneck by 1,000 and 10,000 records.
- At 10,000 records, the nested benchmark used 300 user reads and 300 parallel subcollection queries, returning only 3000 of the 10,000 documents due limits.
- This confirms that a centralized indexed service query should replace the Admin nested fan-out for normal loading.
- Legacy nested-only records may require an explicit migration or fallback path.

## Existing Indexes

The repository has Firestore indexes for:

- Orders
- Invoices
- Notifications
- Announcements
- Push receipts
- Reward transactions

No dedicated service admin collection index is required for a simple top-level 300-document query, but pagination/filter combinations may require indexes.

## Remaining Performance Work

- Implement a centralized Admin service query before the nested fallback.
- Add cursor pagination for users and Admin services.
- Measure native cold/warm UI timing.
- Measure real Firestore emulator network and read counts in the browser/native Network panel.
- Run slow/offline and 10,000-record native tests.

