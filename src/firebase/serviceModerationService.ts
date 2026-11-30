import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebaseConfig';

type MarketplaceItemType = 'service' | 'ticket';

type ModerateMarketplaceListingRequest = {
  serviceId: string;
  artistId?: string;
  itemType: MarketplaceItemType;
  decision: 'approve' | 'remove';
};

type ModerateMarketplaceListingResponse = {
  changed: boolean;
  notificationCreated: boolean;
  notificationAvailable: boolean;
  notificationId: string;
};

const moderateMarketplaceListingCallable = httpsCallable<
  ModerateMarketplaceListingRequest,
  ModerateMarketplaceListingResponse
>(getFunctions(app, 'europe-west1'), 'moderateMarketplaceListing');

export async function moderateMarketplaceListing(
  request: ModerateMarketplaceListingRequest,
): Promise<ModerateMarketplaceListingResponse> {
  const result = await moderateMarketplaceListingCallable(request);
  if (
    !result.data ||
    typeof result.data.changed !== 'boolean' ||
    typeof result.data.notificationCreated !== 'boolean' ||
    typeof result.data.notificationAvailable !== 'boolean' ||
    typeof result.data.notificationId !== 'string'
  ) {
    throw new Error('The listing moderation response was invalid.');
  }
  return result.data;
}
