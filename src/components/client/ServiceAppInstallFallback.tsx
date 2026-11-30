import { useEffect } from "react";
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const APP_STORE_URL = "https://apps.apple.com/app/id6806084637";
const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.jonass7896.InEvent";

const getStoreUrl = (userAgent: string, maxTouchPoints: number) => {
  if (/android/i.test(userAgent)) return PLAY_STORE_URL;
  if (
    /iphone|ipad|ipod/i.test(userAgent) ||
    (/macintosh/i.test(userAgent) && maxTouchPoints > 1)
  ) {
    return APP_STORE_URL;
  }
  return null;
};

export const isMobileAppLinkFallback = (
  userAgent: string,
  maxTouchPoints: number,
) => getStoreUrl(userAgent, maxTouchPoints) !== null;

export function ServiceAppInstallFallback() {
  useEffect(() => {
    if (
      Platform.OS !== "web" ||
      typeof navigator === "undefined" ||
      typeof window === "undefined"
    ) {
      return;
    }

    const storeUrl = getStoreUrl(navigator.userAgent, navigator.maxTouchPoints);
    if (!storeUrl) return;

    let appWasOpened = false;
    const markAppOpened = () => {
      if (document.visibilityState === "hidden") appWasOpened = true;
    };
    const appUrl = `inevent://${window.location.pathname}${window.location.search}${window.location.hash}`;

    document.addEventListener("visibilitychange", markAppOpened);
    window.addEventListener("pagehide", markAppOpened);

    const appLaunchTimer = window.setTimeout(() => {
      window.location.href = appUrl;
    }, 0);
    const storeRedirectTimer = window.setTimeout(() => {
      if (!appWasOpened && document.visibilityState === "visible") {
        window.location.replace(storeUrl);
      }
    }, 1800);

    return () => {
      window.clearTimeout(appLaunchTimer);
      window.clearTimeout(storeRedirectTimer);
      document.removeEventListener("visibilitychange", markAppOpened);
      window.removeEventListener("pagehide", markAppOpened);
    };
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.brand}>InEvent</Text>
        <Text style={styles.title}>Ouvrez ce service dans l’application</Text>
        <Text style={styles.description}>
          Installez InEvent pour découvrir ce service et contacter le prestataire.
          Après l’installation, rouvrez le lien partagé.
        </Text>
        <ActivityIndicator color="#4C4EC7" style={styles.indicator} />
        <Text style={styles.redirectText}>Redirection vers votre boutique…</Text>
        <TouchableOpacity
          accessibilityRole="link"
          onPress={() => window.location.assign(APP_STORE_URL)}
          style={styles.storeButton}
        >
          <Text style={styles.storeButtonText}>Télécharger sur l’App Store</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="link"
          onPress={() => window.location.assign(PLAY_STORE_URL)}
          style={styles.storeButton}
        >
          <Text style={styles.storeButtonText}>Télécharger sur Google Play</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    minHeight: "100%",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#F7F8FB",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 28,
    shadowColor: "#042C57",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 4,
  },
  brand: {
    color: "#4C4EC7",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 16,
  },
  title: {
    color: "#042C57",
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 12,
  },
  description: {
    color: "#64748B",
    fontSize: 15,
    lineHeight: 23,
    textAlign: "center",
  },
  indicator: {
    marginTop: 24,
  },
  redirectText: {
    color: "#64748B",
    fontSize: 13,
    marginTop: 10,
    marginBottom: 16,
  },
  storeButton: {
    width: "100%",
    alignItems: "center",
    backgroundColor: "#4C4EC7",
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginTop: 10,
  },
  storeButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "600",
  },
});
