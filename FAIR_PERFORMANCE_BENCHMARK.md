# Fair Performance Benchmark

Validation date: 2026-12-19

## Method

The benchmark used equivalent top-level and nested datasets and returned at most 300 documents for all fairness comparisons. Dataset sizes were 10, 100, 1,000, and 10,000 documents.

Nested implementation:

- Artist query limited to 300.
- Nested subcollections queried in parallel.
- Results capped at 300 documents.

Centralized implementation:

- Top-level collection query.
- Results capped at 300 documents.

## Results

| Dataset | Central cold ms/docs/bytes | Central warm ms | Nested cold ms/docs/bytes/network queries | Nested warm ms |
|---|---|---|---|---|
| 10 | 133.11 / 10 / 1780 | 11.95 | 67.70 / 10 / 1827 / 1 | 25.79 |
| 100 | 52.84 / 100 / 17890 | 38.42 | 69.58 / 100 / 18351 / 10 | 55.81 |
| 1,000 | 106.13 / 300 / 54234 | 46.83 | 397.50 / 300 / 58901 / 100 | 298.55 |
| 10,000 | 306.76 / 300 / 54824 | 174.17 | 3599.91 / 300 / 69116 / 300 | 2343.53 |

## Findings

- The centralized query remains fast and single-query at 10,000 records.
- The nested implementation performs 300 network queries and remains approximately 20 times slower on the 10,000-record cold benchmark.
- Equal returned record counts remove the previous benchmark comparison mismatch.
- Payload size remains close, but network fan-out dominates nested latency.

## Native/Remote Limitation

These are local emulator measurements, not native-device or remote-Firebase measurements. Native UI timing, real network latency, payload transfer, and read billing remain to be measured on staging devices.
