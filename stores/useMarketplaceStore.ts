import { create } from 'zustand';

interface MarketplaceState {
  serviceCount: number;
  setServiceCount: (count: number) => void;
}

export const useMarketplaceStore = create<MarketplaceState>((set) => ({
  serviceCount: 0,
  setServiceCount: (serviceCount) => set({ serviceCount }),
}));
