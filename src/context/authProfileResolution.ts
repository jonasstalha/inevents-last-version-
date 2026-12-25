export type AuthProfileResolution = 'ready' | 'pending' | 'missing';

export const resolveAuthProfileResolution = (
  profileExists: boolean,
  profileWritePending: boolean,
): AuthProfileResolution => {
  if (profileExists) return 'ready';
  return profileWritePending ? 'pending' : 'missing';
};
