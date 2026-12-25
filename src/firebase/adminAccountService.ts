import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from './firebaseConfig';

type DeleteAdminUserRequest = {
  userId: string;
};

type DeleteAdminUserResponse = {
  success: boolean;
};

const deleteAdminUserCallable = httpsCallable<DeleteAdminUserRequest, DeleteAdminUserResponse>(
  getFunctions(app, 'europe-west1'),
  'deleteAdminUser',
);

export async function deleteAdminUser(userId: string): Promise<void> {
  if (!userId || userId.includes('/')) {
    throw new Error('A valid user ID is required.');
  }
  const result = await deleteAdminUserCallable({ userId });
  if (!result.data?.success) {
    throw new Error('The server did not confirm account deletion.');
  }
}
