import { serverTimestamp } from 'firebase/firestore';
import { LEGAL_DOCUMENT_VERSION } from '../constants/legal';

export interface LegalConsentSelection {
  termsOfServiceAccepted: boolean;
  privacyPolicyAccepted: boolean;
}

export const createLegalConsentRecord = (selection: LegalConsentSelection) => {
  if (!selection.termsOfServiceAccepted || !selection.privacyPolicyAccepted) {
    throw new Error('You must accept the Terms of Service and Privacy Policy to create an account.');
  }

  const acceptedAt = serverTimestamp();
  return {
    termsOfService: {
      accepted: true,
      version: LEGAL_DOCUMENT_VERSION,
      acceptedAt,
    },
    privacyPolicy: {
      accepted: true,
      version: LEGAL_DOCUMENT_VERSION,
      acceptedAt,
    },
  };
};
