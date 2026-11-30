export interface HomeTicketRecord {
  id: string | number;
  availableTickets?: number;
  createdAt?: unknown;
}

export interface HomeTicketData<TTicket extends HomeTicketRecord> {
  tickets: TTicket[];
  eventCount: number;
  topTickets: TTicket[];
}

export function fetchHomeTicketData<TTicket extends HomeTicketRecord>(
  fetchTickets: () => Promise<TTicket[]>,
): Promise<HomeTicketData<TTicket>>;

export function mapWithConcurrency<TItem, TResult>(
  items: readonly TItem[],
  concurrency: number,
  mapper: (item: TItem, index: number) => Promise<TResult>,
): Promise<TResult[]>;
