import Constants from 'expo-constants';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

export function canLoadExpoNotifications(): boolean {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  if (Constants.appOwnership === 'expo') return false;

  if (Platform.OS === 'android') {
    return requireOptionalNativeModule('ExpoTopicSubscriptionModule') !== null;
  }

  return true;
}
