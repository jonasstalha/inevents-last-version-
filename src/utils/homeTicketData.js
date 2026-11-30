const fetchHomeTicketData = async (fetchTickets) => {
  const tickets = await fetchTickets();
  const topTickets = [...tickets]
    .sort((left, right) => {
      if (typeof right.availableTickets === 'number' && typeof left.availableTickets === 'number') {
        return right.availableTickets - left.availableTickets;
      }
      if (right.createdAt && left.createdAt) {
        return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      }
      return (Number(right.id) || 0) - (Number(left.id) || 0);
    })
    .slice(0, 8);

  return { tickets, eventCount: tickets.length, topTickets };
};

const mapWithConcurrency = async (items, concurrency, mapper) => {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError('Concurrency must be a positive integer.');
  }

  const results = new Array(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, items.length);

  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index], index);
    }
  }));

  return results;
};

module.exports = { fetchHomeTicketData, mapWithConcurrency };
