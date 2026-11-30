import { Alert, Platform } from 'react-native';

type RuntimeGlobal = typeof globalThis & {
  process?: {
    on?: (event: 'unhandledRejection', listener: (reason: unknown) => void) => void;
  };
  addEventListener?: (
    event: 'unhandledrejection',
    listener: (event: Event) => void,
  ) => void;
};

function showFriendlyAlert() {
  try {
    Alert.alert(
      'Unexpected Error',
      'An unexpected error occurred. Please try again or restart the app.',
      [{ text: 'OK' }],
      { cancelable: true },
    );
  } catch (e) {
    // ignore — Alert may not be available in some environments
    if (Platform.OS === 'web') console.error('UI alert failed', e);
  }
}

export function installGlobalErrorHandler() {
  try {
    // JS uncaught exceptions
    const defaultHandler = (ErrorUtils && (ErrorUtils.getGlobalHandler?.() || (ErrorUtils as any)._globalHandler)) || undefined;

    ErrorUtils.setGlobalHandler((error: any, isFatal?: boolean) => {
      console.error('Global JS error caught:', error, 'isFatal:', isFatal);
      showFriendlyAlert();
      if (typeof defaultHandler === 'function') {
        try {
          defaultHandler(error, isFatal);
        } catch (e) {
          console.error('Default error handler failed', e);
        }
      }
    });
  } catch (e) {
    console.warn('Could not set ErrorUtils handler:', e);
  }

  // Unhandled promise rejections
  try {
    const runtimeGlobal = globalThis as RuntimeGlobal;
    if (runtimeGlobal.process?.on) {
      runtimeGlobal.process.on('unhandledRejection', (reason) => {
        console.error('Unhandled promise rejection:', reason);
        showFriendlyAlert();
      });
    } else {
      // Fallback for environments exposing window.addEventListener
      if (typeof runtimeGlobal.addEventListener === 'function') {
        runtimeGlobal.addEventListener('unhandledrejection', (evt) => {
          console.error('Unhandled rejection event:', evt);
          showFriendlyAlert();
        });
      }
    }
  } catch (e) {
    console.warn('Could not set unhandledRejection handler:', e);
  }
}

// Auto-install when imported
installGlobalErrorHandler();
