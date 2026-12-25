import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebaseConfig';

type ManageAdminCouponRequest = {
  action: 'create' | 'update' | 'delete';
  couponId?: string;
  coupon?: Record<string, unknown>;
  isActive?: boolean;
};

type ManageAdminCouponResponse = {
  success: boolean;
  couponId: string;
};

const manageAdminCouponCallable = httpsCallable<ManageAdminCouponRequest, ManageAdminCouponResponse>(
  getFunctions(app, 'europe-west1'),
  'manageAdminCoupon',
);

export async function createAdminCoupon(coupon: Record<string, unknown>): Promise<string> {
  const result = await manageAdminCouponCallable({ action: 'create', coupon });
  if (!result.data?.success || typeof result.data.couponId !== 'string') {
    throw new Error('The server did not confirm coupon creation.');
  }
  return result.data.couponId;
}

export async function updateAdminCoupon(couponId: string, isActive: boolean): Promise<void> {
  const result = await manageAdminCouponCallable({ action: 'update', couponId, isActive });
  if (!result.data?.success) throw new Error('The server did not confirm coupon update.');
}

export async function deleteAdminCoupon(couponId: string): Promise<void> {
  const result = await manageAdminCouponCallable({ action: 'delete', couponId });
  if (!result.data?.success) throw new Error('The server did not confirm coupon deletion.');
}
