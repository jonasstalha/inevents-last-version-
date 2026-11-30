const assert = require('node:assert/strict');
const test = require('node:test');
const { fetchHomeTicketData, mapWithConcurrency } = require('./homeTicketData');

test('uses one ticket fetch for the event count and trending list', async () => {
  let fetchCount = 0;
  const tickets = [
    { id: 'older', createdAt: new Date('2025-01-01') },
    { id: 'newer', createdAt: new Date('2025-02-01') },
    { id: 'most-available', availableTickets: 50 },
  ];

  const result = await fetchHomeTicketData(async () => {
    fetchCount += 1;
    return tickets;
  });

  assert.equal(fetchCount, 1);
  assert.equal(result.eventCount, tickets.length);
  assert.deepEqual(result.tickets, tickets);
  assert.deepEqual(result.topTickets.map((ticket) => ticket.id), [
    'newer',
    'older',
    'most-available',
  ]);
});

test('limits trending tickets to eight without mutating the shared ticket result', async () => {
  const tickets = Array.from({ length: 10 }, (_, index) => ({
    id: String(index),
    createdAt: new Date(2025, 0, index + 1),
  }));
  const result = await fetchHomeTicketData(async () => tickets);

  assert.equal(result.topTickets.length, 8);
  assert.deepEqual(result.tickets, tickets);
  assert.equal(result.topTickets[0].id, '9');
});

test('bounds concurrent work and preserves input order', async () => {
  let active = 0;
  let maximumActive = 0;
  const result = await mapWithConcurrency([0, 1, 2, 3, 4], 2, async (value) => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active -= 1;
    return value * 10;
  });

  assert.equal(maximumActive, 2);
  assert.deepEqual(result, [0, 10, 20, 30, 40]);
});

test('rejects invalid concurrency instead of silently running unbounded', async () => {
  await assert.rejects(
    mapWithConcurrency([1], 0, async (value) => value),
    RangeError,
  );
});
