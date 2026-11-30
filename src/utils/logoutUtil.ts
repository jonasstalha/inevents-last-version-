/**
 * Comprehensive logout utility for inevents app
 * Handles Firebase auth, AsyncStorage, and app state cleanup
 */

import AsyncStorage from "@react-native-async-storage/async-storage";
import { getAuth, signOut } from "firebase/auth";
import { unregisterPushTokenForUser } from "../services/pushNotifications";

export interface LogoutOptions {
  clearAllStorage?: boolean;
  redirectTo?: string;
  showSuccessMessage?: boolean;
}

export const performCompleteLogout = async (options: LogoutOptions = {}) => {
  const { clearAllStorage = true, showSuccessMessage = false } = options;

  console.log("🔄 Starting complete logout process...");

  let authError: unknown;
  try {
    console.log("🔐 Signing out from Firebase...");
    const auth = getAuth();
    if (auth.currentUser) {
      try {
        await unregisterPushTokenForUser(auth.currentUser.uid);
      } catch (error) {
        console.error("Push token cleanup failed during logout:", error);
        authError = error;
      }
      await signOut(auth);
      console.log("✅ Firebase authentication logout completed");
    } else {
      console.log("ℹ️ No Firebase user was logged in");
    }
  } catch (error) {
    authError = error;
    console.error("❌ Firebase logout failed:", error);
  }

  // Storage cleanup is best-effort: missing cache files must not block logout.
  await clearCachedData();
  try {
    if (clearAllStorage) {
      await AsyncStorage.clear();
      console.log("✅ AsyncStorage completely cleared");
    } else {
      const authKeys = [
        "userToken",
        "refreshToken",
        "userData",
        "authState",
        "lastLoginTime",
        "userPreferences",
        "profileImage",
        "artistProfile",
        "artistData",
      ];
      await AsyncStorage.multiRemove(authKeys);
      console.log("✅ Auth-related AsyncStorage keys cleared");
    }
  } catch (storageError) {
    console.warn("⚠️ AsyncStorage cleanup failed; continuing logout:", storageError);
  }

  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const keysToRemove = allKeys.filter((key) =>
      ["user", "auth", "artist", "firebase", "session", "token"].some((part) =>
        key.toLowerCase().includes(part),
      ),
    );
    if (keysToRemove.length > 0) {
      await AsyncStorage.multiRemove(keysToRemove);
      console.log(`✅ Additional ${keysToRemove.length} keys cleared`);
    }
  } catch (additionalError) {
    console.warn("⚠️ Additional cleanup warning:", additionalError);
  }

  if (authError) {
    return {
      success: false,
      error: authError instanceof Error ? authError.message : "Firebase logout failed",
    };
  }

  console.log("🎉 Complete logout process finished successfully");
  return showSuccessMessage
    ? { success: true, message: "Logged out successfully" }
    : { success: true };
};

/**
 * Clear any additional cached data specific to your app
 */
const clearCachedData = async () => {
  try {
    // Clear any app-specific cached data here
    // For example: image cache, downloaded files, temporary data, etc.

    // Comprehensive cache clearing for inevents app
    const cacheKeys = [
      // Artist-related cache
      "artistsCache",
      "artistProfile",
      "artistServices",
      "artistSettings",
      "artistStats",
      "@saved_artists", // 🔥 Clear saved/liked artists on logout

      // Event and service cache
      "eventsCache",
      "servicesCache",
      "ticketsCache",
      "ordersCache",

      // User activity cache
      "searchHistory",
      "recentActivity",
      "viewHistory",
      "favoriteArtists",
      "bookmarkedEvents",

      // UI state cache
      "navigationState",
      "tabState",
      "filterPreferences",
      "sortPreferences",

      // Media cache
      "imageCache",
      "profileImages",
      "serviceImages",

      // Auth-related cache (backup clearing)
      "firebaseUser",
      "authToken",
      "sessionData",
      "loginCredentials",

      // App state
      "appState",
      "userRole",
      "currentScreen",
      "lastActiveTab",
    ];

    await AsyncStorage.multiRemove(cacheKeys);
    console.log("✅ Comprehensive app cache cleared");

    // Also clear any Redux persist storage if used
    try {
      await AsyncStorage.removeItem("persist:root");
      console.log("✅ Redux persist storage cleared");
    } catch (persistError) {
      console.log("ℹ️ No Redux persist storage found (normal)");
    }
  } catch (error) {
    console.error("⚠️ Cache clearing error (non-critical):", error);
    // Don't throw - this is non-critical
  }
};

/**
 * Quick logout for emergencies or force logout scenarios
 */
export const emergencyLogout = async () => {
  try {
    // Force clear everything without waiting for Firebase
    await AsyncStorage.clear();

    // Try Firebase logout but don't wait for it
    const auth = getAuth();
    const cleanup = auth.currentUser
      ? unregisterPushTokenForUser(auth.currentUser.uid).catch((error) => {
          console.warn("Push token cleanup failed during emergency logout:", error);
        })
      : Promise.resolve();
    cleanup.then(() => signOut(auth)).catch((error) => {
      console.warn("Firebase logout failed during emergency logout:", error);
    });

    console.log("🚨 Emergency logout completed");
    return { success: true };
  } catch (error) {
    console.error("❌ Emergency logout failed:", error);
    return { success: false, error: "Emergency logout failed" };
  }
};

export default performCompleteLogout;
