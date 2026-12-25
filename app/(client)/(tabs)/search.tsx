import {
  faArrowRight,
  faAward,
  faBriefcase,
  faCamera,
  faCoffee,
  faFileText,
  faFilm,
  faFilter,
  faGift,
  faHeart,
  faMapPin,
  faMusic,
  faQuestionCircle,
  faSearch,
  faShare,
  faShield,
  faSmile,
  faStar,
  faTh,
  faUser,
  faUsers,
  faXmark,
} from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-native-fontawesome";
import { Image as CachedImage } from "expo-image";
import * as Clipboard from "expo-clipboard";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import * as Animatable from "react-native-animatable";
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef, releaseCapture } from "react-native-view-shot";

import { ArtistCard } from "@/src/components/artist/ArtistCard";
import { Theme } from "@/src/constants/theme";
import { useApp } from "@/src/context/AppContext";
import { useAuth } from "@/src/context/AuthContext";
import {
  MarketplaceArtistSummary,
  MarketplaceCursor,
  MarketplaceFilters,
  MarketplaceSearchResponse,
  MarketplaceServiceSummary,
  searchMarketplace,
} from "@/src/firebase/marketplaceSearchService";
import {
  isMarketplaceCacheFresh,
  shouldRevalidateMarketplaceCache,
} from "@/src/firebase/marketplaceCachePolicy";
import {
  clearSearchNavigationStartedAt,
  getSearchNavigationStartedAt,
} from "@/src/utils/marketplaceNavigationTiming";
import { Artist } from "@/src/models/types";
import {
  createServiceShareCaption,
  createServiceShareLink,
  getServicePriceLabel,
  getServiceRating,
  type ServiceImageFormat,
} from "@/src/utils/serviceSharing";
import {
  shareServiceImage,
} from "@/src/utils/shareServiceMedia";

// ─── Types ──────────────────────────────────────────────────────────────────
interface Category {
  id: string;
  name: string;
  icon: string;
}
interface FeaturedService {
  id: number;
  title: string;
  icon: string;
}

// ─── Constants ───────────────────────────────────────────────────────────────
const MARKETPLACE_PAGE_SIZE = 20;
const MARKETPLACE_SERVICE_PAGE_SIZE = 7;
const MARKETPLACE_SERVICE_CACHE_KEY = "@marketplace:service-search:v3";
const MARKETPLACE_SERVICE_CACHE_TTL_MS = 2 * 60 * 1000;

interface CachedMarketplaceServices {
  requestKey: string;
  response: MarketplaceSearchResponse<MarketplaceServiceSummary>;
  cachedAt: number;
}

const isCachedMarketplaceServices = (value: unknown): value is CachedMarketplaceServices => {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  if (typeof entry.requestKey !== "string" || !entry.response || typeof entry.response !== "object") {
    return false;
  }
  const response = entry.response as Record<string, unknown>;
  return Array.isArray(response.results)
    && typeof response.totalHits === "number"
    && typeof response.hasMore === "boolean"
    && (response.nextCursor === null || typeof response.nextCursor === "object")
    && typeof entry.cachedAt === "number"
    && Number.isFinite(entry.cachedAt);
};

const readCachedMarketplaceServices = async (
  requestKey: string,
): Promise<{ response: MarketplaceSearchResponse<MarketplaceServiceSummary>; isFresh: boolean } | null> => {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(MARKETPLACE_SERVICE_CACHE_KEY);
  } catch (error) {
    console.warn("Could not read cached marketplace services:", error);
    return null;
  }
  if (!raw) return null;

  let cached: unknown;
  try {
    cached = JSON.parse(raw);
  } catch (error) {
    console.warn("Ignoring invalid cached marketplace services:", error);
    return null;
  }
  if (!isCachedMarketplaceServices(cached) || cached.requestKey !== requestKey) return null;
  return {
    response: cached.response,
    isFresh: isMarketplaceCacheFresh(
      cached.cachedAt,
      Date.now(),
      MARKETPLACE_SERVICE_CACHE_TTL_MS,
    ),
  };
};

const writeCachedMarketplaceServices = async (
  requestKey: string,
  response: MarketplaceSearchResponse<MarketplaceServiceSummary>,
) => {
  try {
    await AsyncStorage.setItem(
      MARKETPLACE_SERVICE_CACHE_KEY,
      JSON.stringify({ requestKey, response, cachedAt: Date.now() } satisfies CachedMarketplaceServices),
    );
  } catch (error) {
    console.warn("Could not cache marketplace services:", error);
  }
};

const categories: Category[] = [
  { id: "mariage", name: "Mariage", icon: "heart" },
  { id: "anniversaire", name: "Anniversaire", icon: "gift" },
  { id: "traiteur", name: "Traiteur", icon: "coffee" },
  { id: "musique", name: "Musique", icon: "music" },
  { id: "neggafa", name: "Neggafa", icon: "user" },
  { id: "conference", name: "Conference", icon: "briefcase" },
  { id: "evenement", name: "Evenement d'entreprise", icon: "users" },
  { id: "kermesse", name: "Kermesse", icon: "smile" },
  { id: "henna", name: "Henna", icon: "award" },
  { id: "photographie", name: "Photographie", icon: "camera" },
  { id: "animation", name: "Animation", icon: "film" },
  { id: "decoration", name: "Decoration", icon: "award" },
  { id: "buffet", name: "Buffet", icon: "coffee" },
];

function mergeUniqueById<T>(
  current: T[],
  incoming: T[],
  getId: (item: T) => string,
): T[] {
  const seen = new Set(current.map(getId));
  return [...current, ...incoming.filter((item) => {
    const key = getId(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  })];
}

const toArtist = (summary: MarketplaceArtistSummary): Artist => ({
  id: summary.id,
  email: '',
  name: summary.name,
  role: 'artist',
  profileImage: summary.profileImage,
  bio: summary.bio,
  storeId: summary.storeId,
  storeName: summary.name,
  rating: normalizeRating(summary.averageRating, summary.avgRating, summary.rating),
  ratingCount: normalizeRatingCount(
    summary.ratingCount,
    summary.reviewCount,
    summary.reviewsCount,
    summary.totalRatings,
  ),
  categories: summary.categories,
  location: summary.location,
  featured: summary.featured,
  specialization: summary.specialization,
  createdAt: new Date(summary.createdAtTimestamp || 0),
});

const normalizeRating = (...values: unknown[]): number => {
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;
    const rating = Number(value);
    if (Number.isFinite(rating) && rating > 0 && rating <= 5) return rating;
  }
  return 0;
};

const normalizeRatingCount = (...values: unknown[]): number => {
  for (const value of values) {
    if (value === null || value === undefined || value === "") continue;
    const count = Number(value);
    if (Number.isFinite(count) && count > 0) return Math.floor(count);
  }
  return 0;
};

const CARD_ACCENT_COLORS = ["#4C4EC7", "#4C4EC7", "#64748b"];

const getIconByName = (iconName: string) => {
  const iconMap: { [key: string]: any } = {
    heart: faHeart,
    gift: faGift,
    coffee: faCoffee,
    music: faMusic,
    user: faUser,
    briefcase: faBriefcase,
    users: faUsers,
    smile: faSmile,
    award: faAward,
    camera: faCamera,
    film: faFilm,
    grid: faTh,
    shield: faShield,
    "help-circle": faQuestionCircle,
    "file-text": faFileText,
  };
  return iconMap[iconName] || faHeart;
};

// ─── Skeleton Card ──────────────────────────────────────────────────────────
const SkeletonCard = React.memo(() => {
  const shimmer = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: 1,
          duration: 900,
          useNativeDriver: true,
        }),
        Animated.timing(shimmer, {
          toValue: 0,
          duration: 900,
          useNativeDriver: true,
        }),
      ]),
    ).start();
  }, [shimmer]);
  const opacity = shimmer.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0.7],
  });
  return (
    <View style={skeletonStyles.card}>
      <Animated.View style={[skeletonStyles.image, { opacity }]} />
      <View style={skeletonStyles.body}>
        <Animated.View
          style={[skeletonStyles.line, skeletonStyles.lineTitle, { opacity }]}
        />
        <Animated.View
          style={[skeletonStyles.line, skeletonStyles.lineMid, { opacity }]}
        />
        <Animated.View
          style={[skeletonStyles.line, skeletonStyles.lineShort, { opacity }]}
        />
        <View style={skeletonStyles.footer}>
          <Animated.View style={[skeletonStyles.badge, { opacity }]} />
          <Animated.View style={[skeletonStyles.btn, { opacity }]} />
        </View>
      </View>
    </View>
  );
});

const skeletonStyles = StyleSheet.create({
  card: {
    backgroundColor: "#FFFFF0",
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 16,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
  },
  image: { width: "100%", height: 140, backgroundColor: "#e2e8f0" },
  body: { padding: 16 },
  line: { borderRadius: 6, backgroundColor: "#e2e8f0", marginBottom: 10 },
  lineTitle: { height: 18, width: "75%" },
  lineMid: { height: 13, width: "90%" },
  lineShort: { height: 13, width: "55%" },
  footer: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  badge: {
    height: 28,
    width: 80,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
  },
  btn: {
    height: 34,
    width: 110,
    borderRadius: 10,
    backgroundColor: "#e2e8f0",
  },
});

// ─── Service Card ────────────────────────────────────────────────────────────
const CachedServiceImage = React.memo(
  ({
    uri,
    priority,
    requestKey,
    onImageLoad,
  }: {
    uri: string;
    priority: "high" | "normal";
    requestKey: string;
    onImageLoad?: (requestKey: string) => void;
  }) => {
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
      setLoaded(false);
    }, [uri]);

    return (
      <>
        {!loaded && (
          <View style={styles.serviceImagePlaceholder}>
            <FontAwesomeIcon
              icon={faBriefcase}
              size={40}
              color="rgba(255,255,255,0.45)"
            />
          </View>
        )}
        <CachedImage
          source={uri}
          style={[styles.serviceImage, { opacity: loaded ? 1 : 0 }]}
          contentFit="cover"
          cachePolicy="memory-disk"
          priority={priority}
          transition={150}
          recyclingKey={uri}
          onLoad={() => {
            setLoaded(true);
            onImageLoad?.(requestKey);
          }}
        />
      </>
    );
  },
);

interface ServiceCardProps {
  service: MarketplaceServiceSummary;
  onPress: (service: MarketplaceServiceSummary) => void;
  onShare: (service: MarketplaceServiceSummary) => void;
  index: number;
  requestKey: string;
  onImageLoad?: (requestKey: string) => void;
}

const ServiceCard = React.memo(
  ({ service, onPress, onShare, index, requestKey, onImageLoad }: ServiceCardProps) => {
    const scaleAnim = useRef(new Animated.Value(1)).current;
    const accentColor = CARD_ACCENT_COLORS[index % CARD_ACCENT_COLORS.length];
    const ratingCount = normalizeRatingCount(
      service.ratingCount,
      service.reviewCount,
      service.reviewsCount,
      service.totalRaters,
      service.totalRatings,
    );
    const totalRating = Number(service.totalRating ?? service.ratingTotal);
    const ratingFromTotal = ratingCount > 0 && Number.isFinite(totalRating) && totalRating > 0
      ? totalRating / ratingCount
      : 0;
    const averageRating = normalizeRating(
      service.averageRating,
      service.avgRating,
      service.rating,
      ratingFromTotal,
    );
    const ratingText = averageRating > 0 ? averageRating.toFixed(1) : "New";
    const ordersCount = service.ordersCount || 0;
    const listingImage = service.thumbnail || service.image;

    const handlePressIn = useCallback(() => {
      Animated.spring(scaleAnim, {
        toValue: 0.97,
        useNativeDriver: true,
        speed: 50,
        bounciness: 4,
      }).start();
    }, [scaleAnim]);

    const handlePressOut = useCallback(() => {
      Animated.spring(scaleAnim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 50,
        bounciness: 4,
      }).start();
    }, [scaleAnim]);

    return (
      <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
        <TouchableOpacity
          style={styles.serviceCard}
          onPress={() => onPress(service)}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          activeOpacity={1}
        >
          {/* Image / Cover */}
          <View
            style={[
              styles.serviceImageContainer,
              { backgroundColor: accentColor },
            ]}
          >
            {listingImage &&
            typeof listingImage === "string" &&
            listingImage.startsWith("http") ? (
              <CachedServiceImage
                uri={listingImage}
                priority={index < 7 ? "high" : "normal"}
                requestKey={requestKey}
                onImageLoad={onImageLoad}
              />
            ) : (
              <View style={styles.serviceImagePlaceholder}>
                <FontAwesomeIcon
                  icon={faBriefcase}
                  size={40}
                  color="rgba(255,255,255,0.45)"
                />
              </View>
            )}
            {/* Dark gradient overlay on image */}
            <View style={styles.imageGradientOverlay} />

            {/* Category badge top-left */}
            {service.category ? (
              <View
                style={[styles.categoryBadge, { backgroundColor: accentColor }]}
              >
                <Text style={styles.categoryBadgeText}>{service.category}</Text>
              </View>
            ) : undefined}

            {/* Price badge top-right */}
            <View style={styles.priceBadge}>
              <Text style={styles.priceBadgeText}>{service.basePrice} MAD</Text>
            </View>
          </View>

          {/* Content */}
          <View style={styles.serviceContent}>
            <Text style={styles.serviceTitle} numberOfLines={1}>
              {service.title || "Service disponible"}
            </Text>

            {service.location || service.city ? (
              <View style={styles.locationRow}>
                <FontAwesomeIcon
                  icon={faMapPin}
                  size={11}
                  color="#94a3b8"
                  style={{ marginRight: 4 }}
                />
                <Text style={styles.locationText} numberOfLines={1}>
                  {service.location || service.city}
                </Text>
              </View>
            ) : undefined}

            <Text style={styles.serviceDescription} numberOfLines={2}>
              {service.description ||
                "Contactez ce prestataire pour en savoir plus."}
            </Text>

            {/* Footer row */}
            <View style={styles.cardFooter}>
              {/* Rating pill */}
              <View style={styles.ratingPill}>
                <FontAwesomeIcon
                  icon={faStar}
                  size={11}
                  color="#f59e0b"
                  style={{ marginRight: 3 }}
                />
                <Text style={styles.ratingPillText}>{ratingText}</Text>
                {ratingCount > 0 ? (
                  <Text style={styles.ordersText}> · {ratingCount} avis</Text>
                ) : null}
                {ordersCount > 0 ? (
                  <Text style={styles.ordersText}> · {ordersCount} cmd</Text>
                ) : null}
              </View>

              <View style={styles.cardActions}>
                <TouchableOpacity
                  style={styles.shareIconBtn}
                  onPress={() => onShare(service)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <FontAwesomeIcon icon={faShare} size={14} color="#64748b" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.viewButton, { backgroundColor: accentColor }]}
                  onPress={() => onPress(service)}
                >
                  <Text style={styles.viewButtonText}>Voir</Text>
                  <FontAwesomeIcon
                    icon={faArrowRight}
                    size={12}
                    color="#fff"
                    style={{ marginLeft: 4 }}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </TouchableOpacity>
      </Animated.View>
    );
  },
);

// ─── Story Image Template ────────────────────────────────────────────────────
const StoryImageTemplate = React.memo(
  ({
    service,
    format,
    captureRef,
    onAssetsReady,
    onLayout,
  }: {
    service: MarketplaceServiceSummary;
    format: ServiceImageFormat;
    captureRef?: React.RefObject<React.ComponentRef<typeof View> | null>;
    onAssetsReady?: (format: ServiceImageFormat) => void;
    onLayout?: (format: ServiceImageFormat) => void;
  }) => {
    const coverUri = service.image || "";
    const providerAvatar = service.providerImage || "";
    const requiredImages = [coverUri, providerAvatar].filter(Boolean);
    const imageKey = `${service.id}:${format}:${coverUri}:${providerAvatar}`;
    const loadedImageIds = useRef({ key: imageKey, ids: new Set<string>() });
    const [failedCoverKey, setFailedCoverKey] = useState("");
    const [failedAvatarKey, setFailedAvatarKey] = useState("");
    const [settledImageKey, setSettledImageKey] = useState("");
    const isPost = format === "post";
    const rating = getServiceRating(service);
    const price = getServicePriceLabel(service);
    const category = service.category || "Service";
    const providerName = service.providerName || "Prestataire InEvent";
    const serviceLocation = service.location || service.city || "";
    const markImageSettled = (id: string) => {
      if (loadedImageIds.current.key !== imageKey) {
        loadedImageIds.current = { key: imageKey, ids: new Set<string>() };
      }
      loadedImageIds.current.ids.add(id);
      if (loadedImageIds.current.ids.size >= requiredImages.length) {
        setSettledImageKey(imageKey);
      }
    };

    useEffect(() => {
      if (requiredImages.length === 0) setSettledImageKey(imageKey);
      if (settledImageKey === imageKey) onAssetsReady?.(format);
    }, [format, imageKey, onAssetsReady, requiredImages.length, settledImageKey]);

    const initials = providerName
      .split(" ")
      .slice(0, 2)
      .map((w: string) => w[0])
      .join("")
      .toUpperCase();

    return (
      <View
        ref={captureRef}
        style={[storyStyles.canvas, isPost && storyStyles.postCanvas]}
        collapsable={false}
        onLayout={() => onLayout?.(format)}
      >
        {/* Background */}
        <View style={storyStyles.bg} />

        {/* Decorative orbs */}
        <View style={[storyStyles.orb, storyStyles.orbTopLeft]} />
        <View style={[storyStyles.orb, storyStyles.orbTopRight]} />
        <View style={[storyStyles.orb, storyStyles.orbBottom]} />

        {/* Diagonal accent stripe */}
        <View style={storyStyles.diagonalStripe} />

        {/* Cover image */}
        <View style={[storyStyles.coverWrapper, isPost && storyStyles.postCoverWrapper]}>
          {coverUri && failedCoverKey !== `${imageKey}:cover` ? (
            <Image
              source={{ uri: coverUri }}
              style={[storyStyles.coverImage, isPost && storyStyles.postCoverImage]}
              resizeMode="cover"
              onLoad={() => markImageSettled("cover")}
              onError={() => {
                markImageSettled("cover");
                setFailedCoverKey(`${imageKey}:cover`);
              }}
            />
          ) : (
            <View
              style={[
                storyStyles.coverImage,
                isPost && storyStyles.postCoverImage,
                { backgroundColor: "#4C4EC7" },
              ]}
            />
          )}
          <View style={storyStyles.coverBottomFade} />
        </View>

        {/* Content area */}
        <View style={[storyStyles.content, isPost && storyStyles.postContent]}>
          {/* Provider row */}
          <View style={[storyStyles.providerRow, isPost && storyStyles.postProviderRow]}>
            {providerAvatar && failedAvatarKey !== `${imageKey}:avatar` ? (
              <Image
                source={{ uri: providerAvatar }}
                style={[storyStyles.avatarImage, isPost && storyStyles.postAvatarImage]}
                onLoad={() => markImageSettled("avatar")}
                onError={() => {
                  markImageSettled("avatar");
                  setFailedAvatarKey(`${imageKey}:avatar`);
                }}
              />
            ) : (
              <View style={[storyStyles.avatarCircle, isPost && storyStyles.postAvatarCircle]}>
                <Text style={storyStyles.avatarText}>{initials}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
            <Text style={[storyStyles.providerName, isPost && storyStyles.postProviderName]} numberOfLines={1}>
                {providerName}
              </Text>
              {serviceLocation ? (
                <Text style={[storyStyles.providerLocation, isPost && storyStyles.postProviderLocation]} numberOfLines={1}>
                  📍 {serviceLocation}
                </Text>
              ) : null}
              {service.userId ? (
                <Text style={[storyStyles.profileLabel, isPost && storyStyles.postProfileLabel]} numberOfLines={1}>
                  Profil du prestataire
                </Text>
              ) : null}
            </View>
          </View>

          {/* Category pill */}
          <View style={[storyStyles.catPill, isPost && storyStyles.postCatPill]}>
            <Text style={[storyStyles.catText, isPost && storyStyles.postCatText]}>{category.toUpperCase()}</Text>
          </View>

          {/* Title */}
          <Text style={[storyStyles.title, isPost && storyStyles.postTitle]} numberOfLines={2}>
            {service.title || "Service InEvent"}
          </Text>

          {/* Description */}
          <Text style={[storyStyles.desc, isPost && storyStyles.postDesc]} numberOfLines={3}>
            {service.description || "Contactez le prestataire pour en savoir plus."}
          </Text>

          {/* Metrics row */}
          <View style={[storyStyles.metricsRow, isPost && storyStyles.postMetricsRow]}>
            <View style={[storyStyles.priceChip, isPost && storyStyles.postPriceChip]}>
              <Text style={[storyStyles.priceLabel, isPost && storyStyles.postPriceLabel]}>
                {price === "Prix sur demande" ? "TARIF" : "À PARTIR DE"}
              </Text>
              <Text style={[storyStyles.priceValue, isPost && storyStyles.postPriceValue]}>{price}</Text>
            </View>
            {rating ? (
              <View style={[storyStyles.ratingChip, isPost && storyStyles.postRatingChip]}>
                <Text style={[storyStyles.ratingIcon, isPost && storyStyles.postRatingIcon]}>★</Text>
                <Text style={[storyStyles.ratingValue, isPost && storyStyles.postRatingValue]}>{rating.value}</Text>
                <Text style={[storyStyles.ratingCount, isPost && storyStyles.postRatingCount]}>
                  ({rating.count})
                </Text>
              </View>
            ) : (
              <View style={[storyStyles.ratingChip, isPost && storyStyles.postRatingChip]}>
                <Text style={[storyStyles.ratingCount, isPost && storyStyles.postRatingCount]}>
                  Nouveau service
                </Text>
              </View>
            )}
          </View>

          {/* Divider */}
          <View style={[storyStyles.divider, isPost && storyStyles.postDivider]} />

          {/* CTA */}
          <View style={storyStyles.ctaRow}>
            <View style={[storyStyles.ctaBtn, isPost && storyStyles.postCtaBtn]}>
              <Text style={[storyStyles.ctaText, isPost && storyStyles.postCtaText]}>Découvrir le service →</Text>
            </View>
          </View>
        </View>

        {/* Footer branding */}
        <View style={[storyStyles.footer, isPost && storyStyles.postFooter]}>
          <View style={storyStyles.footerDot} />
          <Text style={[storyStyles.footerBrand, isPost && storyStyles.postFooterBrand]}>InEvent</Text>
          <View style={storyStyles.footerDot} />
        </View>
      </View>
    );
  },
);

const storyStyles = StyleSheet.create({
  canvas: {
    width: 1080,
    height: 1920,
    backgroundColor: "#042C57",
    overflow: "hidden",
    position: "relative",
  },
  bg: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#042C57",
  },
  orb: {
    position: "absolute",
    borderRadius: 9999,
  },
  orbTopLeft: {
    width: 600,
    height: 600,
    top: -200,
    left: -200,
    backgroundColor: "rgba(79,70,229,0.18)",
  },
  orbTopRight: {
    width: 400,
    height: 400,
    top: 100,
    right: -150,
    backgroundColor: "rgba(16,185,129,0.12)",
  },
  orbBottom: {
    width: 500,
    height: 500,
    bottom: 100,
    left: -100,
    backgroundColor: "rgba(217,70,239,0.1)",
  },
  diagonalStripe: {
    position: "absolute",
    width: 1400,
    height: 3,
    backgroundColor: "rgba(79,70,229,0.3)",
    top: 680,
    left: -150,
    transform: [{ rotate: "-8deg" }],
  },
  coverWrapper: {
    width: "100%",
    height: 640,
    position: "relative",
    borderBottomLeftRadius: 60,
    borderBottomRightRadius: 60,
    overflow: "hidden",
  },
  coverImage: {
    width: "100%",
    height: "100%",
  },
  coverBottomFade: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 220,
    backgroundColor: "rgba(10,15,30,0.75)",
  },
  content: {
    paddingHorizontal: 72,
    paddingTop: 52,
    flex: 1,
  },
  providerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 36,
    gap: 24,
  },
  avatarCircle: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: "#4C4EC7",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.25)",
  },
  avatarImage: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.25)",
  },
  avatarText: {
    fontSize: 32,
    fontWeight: "800",
    color: "#ffffff",
  },
  providerName: {
    fontSize: 36,
    fontWeight: "700",
    color: "#ffffff",
    letterSpacing: 0.5,
  },
  providerLocation: {
    fontSize: 24,
    color: "rgba(255,255,255,0.55)",
    marginTop: 6,
  },
  profileLabel: {
    fontSize: 18,
    color: "rgba(255,255,255,0.8)",
    marginTop: 8,
    fontWeight: "600",
  },
  catPill: {
    alignSelf: "flex-start",
    borderWidth: 1.5,
    borderColor: "rgba(79,70,229,0.7)",
    backgroundColor: "rgba(79,70,229,0.18)",
    borderRadius: 99,
    paddingHorizontal: 32,
    paddingVertical: 12,
    marginBottom: 28,
  },
  catText: {
    fontSize: 22,
    fontWeight: "700",
    color: "#a5b4fc",
    letterSpacing: 3,
  },
  title: {
    fontSize: 54,
    fontWeight: "900",
    color: "#ffffff",
    lineHeight: 64,
    marginBottom: 24,
    letterSpacing: -0.5,
  },
  desc: {
    fontSize: 30,
    color: "rgba(255,255,255,0.65)",
    lineHeight: 44,
    marginBottom: 40,
  },
  metricsRow: {
    flexDirection: "row",
    gap: 24,
    marginBottom: 40,
  },
  priceChip: {
    backgroundColor: "#04F188",
    borderRadius: 20,
    paddingHorizontal: 36,
    paddingVertical: 20,
    flex: 1,
  },
  priceLabel: {
    fontSize: 18,
    fontWeight: "600",
    color: "rgba(255,255,255,0.7)",
    letterSpacing: 2,
    marginBottom: 4,
  },
  priceValue: {
    fontSize: 40,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: -0.5,
  },
  ratingChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 20,
    paddingHorizontal: 30,
    paddingVertical: 20,
    gap: 10,
  },
  ratingIcon: {
    fontSize: 30,
    color: "#fbbf24",
  },
  ratingValue: {
    fontSize: 40,
    fontWeight: "800",
    color: "#fbbf24",
  },
  ratingCount: {
    fontSize: 24,
    color: "rgba(255,255,255,0.5)",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.1)",
    marginBottom: 40,
  },
  ctaRow: {
    alignItems: "flex-start",
  },
  ctaBtn: {
    backgroundColor: "#4C4EC7",
    borderRadius: 20,
    paddingVertical: 28,
    paddingHorizontal: 56,
  },
  ctaText: {
    fontSize: 34,
    fontWeight: "800",
    color: "#ffffff",
    letterSpacing: 0.5,
  },
  footer: {
    position: "absolute",
    bottom: 72,
    left: 0,
    right: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
  },
  footerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(79,70,229,0.6)",
  },
  footerBrand: {
    fontSize: 28,
    fontWeight: "800",
    color: "#818cf8",
    letterSpacing: 4,
  },
  postCanvas: { height: 1350 },
  postCoverWrapper: { height: 420, borderBottomLeftRadius: 40, borderBottomRightRadius: 40 },
  postCoverImage: { height: "100%" },
  postContent: { paddingHorizontal: 64, paddingTop: 32 },
  postProviderRow: { marginBottom: 20, gap: 20 },
  postAvatarImage: { width: 72, height: 72, borderRadius: 36 },
  postAvatarCircle: { width: 72, height: 72, borderRadius: 36 },
  postProviderName: { fontSize: 30 },
  postProviderLocation: { fontSize: 20, marginTop: 4 },
  postProfileLabel: { fontSize: 16, marginTop: 4 },
  postCatPill: { paddingHorizontal: 24, paddingVertical: 8, marginBottom: 18 },
  postCatText: { fontSize: 18, letterSpacing: 2 },
  postTitle: { fontSize: 42, lineHeight: 50, marginBottom: 16 },
  postDesc: { fontSize: 24, lineHeight: 34, marginBottom: 24 },
  postMetricsRow: { gap: 16, marginBottom: 20 },
  postPriceChip: { borderRadius: 16, paddingHorizontal: 24, paddingVertical: 14 },
  postPriceLabel: { fontSize: 15, letterSpacing: 1 },
  postPriceValue: { fontSize: 28 },
  postRatingChip: { borderRadius: 16, paddingHorizontal: 20, paddingVertical: 14, gap: 6 },
  postRatingIcon: { fontSize: 22 },
  postRatingValue: { fontSize: 28 },
  postRatingCount: { fontSize: 16 },
  postDivider: { marginBottom: 24 },
  postCtaBtn: { borderRadius: 16, paddingVertical: 18, paddingHorizontal: 32 },
  postCtaText: { fontSize: 24 },
  postFooter: { bottom: 36, gap: 14 },
  postFooterBrand: { fontSize: 22 },
});

// ─── Main Screen ─────────────────────────────────────────────────────────────
export default function SearchScreen() {
  const { saveArtist, unsaveArtist, isArtistSaved } = useApp();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const searchRenderedAtRef = useRef(Date.now());
  const authWaitStartedAtRef = useRef(Date.now());
  const authWaitLoggedRef = useRef(false);

  useEffect(() => {
    if (__DEV__) {
      const navigationStartedAt = getSearchNavigationStartedAt();
      console.info("Marketplace Search mounted", {
        renderToEffectMs: Date.now() - searchRenderedAtRef.current,
        navigationToMountMs: navigationStartedAt === null
          ? null
          : Date.now() - navigationStartedAt,
      });
    }
  }, []);

  // Artists state
  const [artists, setArtists] = useState<Artist[]>([]);

  // Services state
  const [services, setLocalServices] = useState<MarketplaceServiceSummary[]>([]);

  // Search requests are not cancellable through Callable Functions; ignore stale generations.
  const requestGenerationRef = useRef(0);
  const firstPageLoadingRef = useRef(false);
  const cursorRef = useRef<MarketplaceCursor | null>(null);
  const hasMoreRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const servicePageStateRef = useRef<{
    requestKey: string | null;
    cursor: MarketplaceCursor | null;
    hasMore: boolean;
  }>({ requestKey: null, cursor: null, hasMore: false });
  const artistPageStateRef = useRef<{
    requestKey: string | null;
    cursor: MarketplaceCursor | null;
    hasMore: boolean;
  }>({ requestKey: null, cursor: null, hasMore: false });
  const loadedServiceRequestKeyRef = useRef<string | null>(null);
  const loadedArtistRequestKeyRef = useRef<string | null>(null);
  const serviceRequestStartedRef = useRef<{ requestKey: string; startedAt: number } | null>(null);
  const firstVisibleServiceLogKeyRef = useRef<string | null>(null);
  const firstVisibleServiceImageLogKeyRef = useRef<string | null>(null);

  const logFirstServiceImageLoad = useCallback((requestKey: string) => {
    if (firstVisibleServiceImageLogKeyRef.current === requestKey) return;
    const requestTiming = serviceRequestStartedRef.current;
    if (requestTiming?.requestKey !== requestKey) return;
    firstVisibleServiceImageLogKeyRef.current = requestKey;
    if (__DEV__) {
      console.info("Marketplace first service image loaded", {
        durationMs: Date.now() - requestTiming.startedAt,
      });
    }
  }, []);

  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMoreDisplay, setHasMoreDisplay] = useState(true);
  const [serviceTotalHits, setServiceTotalHits] = useState(0);
  const [artistTotalHits, setArtistTotalHits] = useState(0);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const lastRetryCountRef = useRef(retryCount);

  // Search & filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [activeTab, setActiveTab] = useState("services");
  const [isLoading, setIsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [serviceDataKey, setServiceDataKey] = useState<string | null>(null);
  const lastRetryTabRef = useRef(activeTab);

  useEffect(() => {
    if (authLoading || authWaitLoggedRef.current) return;
    authWaitLoggedRef.current = true;
    if (__DEV__) {
      console.info("Marketplace auth ready", {
        durationMs: Date.now() - authWaitStartedAtRef.current,
      });
    }
  }, [authLoading]);

  // Filter modal state
  const [showFilterModal, setShowFilterModal] = useState(false);
  const [priceMin, setPriceMin] = useState("");
  const [priceMax, setPriceMax] = useState("");
  const [minRating, setMinRating] = useState(0);
  const [selectedCity, setSelectedCity] = useState("");

  // Share state
  const [showShareModal, setShowShareModal] = useState(false);
  const [selectedServiceForShare, setSelectedServiceForShare] =
    useState<MarketplaceServiceSummary | null>(null);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [shareFormat, setShareFormat] = useState<ServiceImageFormat>("story");
  const [captureReady, setCaptureReady] = useState(false);
  const [captureInstanceKey, setCaptureInstanceKey] = useState(0);
  const captureTemplateRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const shareOperationLockRef = useRef(false);
  const captureReadinessRef = useRef<{
    assetsReady: boolean;
    layoutReady: boolean;
    resolve: (() => void) | null;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ assetsReady: false, layoutReady: false, resolve: null, timer: null });

  // ── Build filter object ───────────────────────────────────────────────────
  const activeFilters = useMemo(
    () => ({
      priceMin: priceMin && Number.isFinite(Number(priceMin)) ? Number(priceMin) : undefined,
      priceMax: priceMax && Number.isFinite(Number(priceMax)) ? Number(priceMax) : undefined,
      minRating: minRating > 0 ? minRating : undefined,
      region: selectedCity || undefined,
      category: selectedCategory !== "All" ? selectedCategory : undefined,
    }),
    [priceMin, priceMax, minRating, selectedCity, selectedCategory],
  );

  const serviceRequestKey = useMemo(
    () => JSON.stringify({
      kind: "services",
      query: searchQuery.trim(),
      filters: activeFilters,
    }),
    [activeFilters, searchQuery],
  );
  const artistRequestKey = useMemo(
    () => JSON.stringify({
      kind: "artists",
      query: searchQuery.trim(),
      category: activeFilters.category,
    }),
    [activeFilters.category, searchQuery],
  );
  const serviceDataKeyRef = useRef(serviceDataKey);
  const servicesRef = useRef(services);
  serviceDataKeyRef.current = serviceDataKey;
  servicesRef.current = services;

  const serviceResults = serviceDataKey === serviceRequestKey ? services : [];
  const artistResults = artists;

  // ── Query the active marketplace tab ──────────────────────────────────────
  useEffect(() => {
    const generation = ++requestGenerationRef.current;
    const kind = activeTab === 'artists' ? 'artists' : 'services';
    const filters: MarketplaceFilters = kind === 'services'
      ? activeFilters
      : { category: activeFilters.category };
    const requestKey = kind === 'services' ? serviceRequestKey : artistRequestKey;
    const shouldForceReload = lastRetryCountRef.current !== retryCount
      && lastRetryTabRef.current === activeTab;
    lastRetryCountRef.current = retryCount;
    lastRetryTabRef.current = activeTab;
    const pageState = kind === 'services' ? servicePageStateRef.current : artistPageStateRef.current;

    if (pageState.requestKey === requestKey) {
      cursorRef.current = pageState.cursor;
      hasMoreRef.current = pageState.hasMore;
    } else {
      cursorRef.current = null;
      hasMoreRef.current = false;
      pageState.requestKey = requestKey;
      pageState.cursor = null;
      pageState.hasMore = false;
    }
    firstPageLoadingRef.current = false;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setHasMoreDisplay(hasMoreRef.current);
    setPaginationError(null);
    setSearchError(null);

    if (kind === 'services') {
      serviceRequestStartedRef.current = { requestKey, startedAt: Date.now() };
      firstVisibleServiceLogKeyRef.current = null;
      firstVisibleServiceImageLogKeyRef.current = null;
      setIsLoading(!(serviceDataKeyRef.current === requestKey && servicesRef.current.length > 0));
    } else {
      setIsLoading(loadedArtistRequestKeyRef.current !== requestKey);
    }

    if (__DEV__) {
      console.info("Marketplace request scheduled", {
        kind,
        durationSinceMountMs: Date.now() - searchRenderedAtRef.current,
        debounceMs: searchQuery.trim() ? 250 : 0,
        filters,
        authReady: !authLoading,
        authContextPresent: Boolean(user),
      });
    }

    firstPageLoadingRef.current = true;
    const timeout = setTimeout(async () => {
      try {
        if (kind === 'services') {
          if (!shouldForceReload && loadedServiceRequestKeyRef.current === requestKey) {
            return;
          }

          if (__DEV__) {
            console.info("Marketplace service cache lookup started", {
              durationSinceMountMs: Date.now() - searchRenderedAtRef.current,
            });
          }
          const cacheLookupStartedAt = Date.now();
          const cachedEntry = await readCachedMarketplaceServices(requestKey);
          if (__DEV__) {
            console.info("Marketplace service cache lookup completed", {
              durationMs: Date.now() - cacheLookupStartedAt,
              hit: Boolean(cachedEntry),
              isFresh: cachedEntry?.isFresh ?? false,
            });
          }
          if (generation !== requestGenerationRef.current) return;
          if (cachedEntry) {
            const cachedResponse = cachedEntry.response;
            setLocalServices(cachedResponse.results);
            setServiceDataKey(requestKey);
            setServiceTotalHits(cachedResponse.totalHits);
            cursorRef.current = cachedResponse.nextCursor;
            hasMoreRef.current = cachedResponse.hasMore;
            pageState.requestKey = requestKey;
            pageState.cursor = cachedResponse.nextCursor;
            pageState.hasMore = cachedResponse.hasMore;
            setHasMoreDisplay(cachedResponse.hasMore);
            if (__DEV__) {
              console.info("Marketplace service cache hit", {
                resultCount: cachedResponse.results.length,
                isFresh: cachedEntry.isFresh,
              });
            }
            if (!shouldRevalidateMarketplaceCache(cachedEntry.isFresh, shouldForceReload)) {
              loadedServiceRequestKeyRef.current = requestKey;
              return;
            }
          }

          if (__DEV__) {
            console.info("Marketplace service callable scheduled", {
              durationSinceMountMs: Date.now() - searchRenderedAtRef.current,
              cacheHit: Boolean(cachedEntry),
              cacheFresh: cachedEntry?.isFresh ?? false,
            });
          }
          const response = await searchMarketplace<MarketplaceServiceSummary>({
            kind,
            query: searchQuery,
            cursor: null,
            pageSize: MARKETPLACE_SERVICE_PAGE_SIZE,
            filters,
          });
          if (generation !== requestGenerationRef.current) return;
          setLocalServices(response.results);
          setServiceDataKey(requestKey);
          setServiceTotalHits(response.totalHits);
          cursorRef.current = response.nextCursor;
          hasMoreRef.current = response.hasMore;
          pageState.requestKey = requestKey;
          pageState.cursor = response.nextCursor;
          pageState.hasMore = response.hasMore;
          setHasMoreDisplay(response.hasMore);
          loadedServiceRequestKeyRef.current = requestKey;
          void writeCachedMarketplaceServices(requestKey, response);
        } else {
          if (!shouldForceReload && loadedArtistRequestKeyRef.current === requestKey) {
            return;
          }

          setArtists([]);
          setArtistTotalHits(0);
          const response = await searchMarketplace<MarketplaceArtistSummary>({
            kind,
            query: searchQuery,
            cursor: null,
            pageSize: MARKETPLACE_PAGE_SIZE,
            filters,
          });
          if (generation !== requestGenerationRef.current) return;
          setArtists(response.results.map(toArtist));
          setArtistTotalHits(response.totalHits);
          cursorRef.current = response.nextCursor;
          hasMoreRef.current = response.hasMore;
          pageState.requestKey = requestKey;
          pageState.cursor = response.nextCursor;
          pageState.hasMore = response.hasMore;
          setHasMoreDisplay(response.hasMore);
          loadedArtistRequestKeyRef.current = requestKey;
        }
      } catch (error) {
        if (generation !== requestGenerationRef.current) return;
        console.error('Marketplace search failed:', error);
        setSearchError('Could not load results. Check your connection and try again.');
      } finally {
        if (generation === requestGenerationRef.current) {
          firstPageLoadingRef.current = false;
          setIsLoading(false);
          setRefreshing(false);
        }
      }
    }, searchQuery.trim() ? 250 : 0);

    return () => {
      clearTimeout(timeout);
      if (generation === requestGenerationRef.current) {
        firstPageLoadingRef.current = false;
      }
    };
  }, [activeTab, activeFilters, authLoading, retryCount, searchQuery, serviceRequestKey, user]);

  const loadMore = useCallback(async () => {
    if (
      firstPageLoadingRef.current
      || loadingMoreRef.current
      || !hasMoreRef.current
      || !cursorRef.current
    ) return;

    const generation = requestGenerationRef.current;
    const kind = activeTab === 'artists' ? 'artists' : 'services';
    const cursor = cursorRef.current;
    const filters: MarketplaceFilters = kind === 'services'
      ? activeFilters
      : { category: activeFilters.category };

    loadingMoreRef.current = true;
    setLoadingMore(true);
    setPaginationError(null);

    try {
      if (kind === 'services') {
        const response = await searchMarketplace<MarketplaceServiceSummary>({
          kind,
          query: searchQuery,
          cursor,
          pageSize: MARKETPLACE_SERVICE_PAGE_SIZE,
          filters,
        });
        if (generation !== requestGenerationRef.current) return;
        setLocalServices((current) => mergeUniqueById(
          current,
          response.results,
          (service) => `${service.userId}:${service.id}`,
        ));
        setServiceTotalHits(response.totalHits);
        cursorRef.current = response.nextCursor;
        hasMoreRef.current = response.hasMore;
        servicePageStateRef.current.cursor = response.nextCursor;
        servicePageStateRef.current.hasMore = response.hasMore;
        setHasMoreDisplay(response.hasMore);
      } else {
        const response = await searchMarketplace<MarketplaceArtistSummary>({
          kind,
          query: searchQuery,
          cursor,
          pageSize: MARKETPLACE_PAGE_SIZE,
          filters,
        });
        if (generation !== requestGenerationRef.current) return;
        setArtists((current) => mergeUniqueById(
          current,
          response.results.map(toArtist),
          (artist) => artist.id,
        ));
        setArtistTotalHits(response.totalHits);
        cursorRef.current = response.nextCursor;
        hasMoreRef.current = response.hasMore;
        artistPageStateRef.current.cursor = response.nextCursor;
        artistPageStateRef.current.hasMore = response.hasMore;
        setHasMoreDisplay(response.hasMore);
      }
    } catch (error) {
      if (generation === requestGenerationRef.current) {
        console.error('Marketplace pagination failed:', error);
        setPaginationError('Could not load more results. Tap to retry.');
      }
    } finally {
      if (generation === requestGenerationRef.current) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [activeFilters, activeTab, searchQuery]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setRetryCount((current) => current + 1);
  }, []);

  // ── URL params ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (params.query) {
      setSearchInput(params.query as string);
      setSearchQuery(params.query as string);
    }
    if (params.category) {
      setSelectedCategory(params.category as string);
    }
  }, [params]);

  // ── Handlers ─────────────────────────────────────────────────────────────
  const handleSearch = useCallback(() => {
    setSearchQuery(searchInput);
    router.setParams({
      query: searchInput || undefined,
      category: selectedCategory !== "All" ? selectedCategory : undefined,
    });
  }, [searchInput, selectedCategory, router]);

  const clearSearch = useCallback(() => {
    setSearchInput("");
    setSearchQuery("");
    router.setParams({ query: undefined });
  }, [router]);

  const handleArtistPress = useCallback(
    (artistId: string) => router.push({ pathname: '/artist-profile', params: { id: artistId } }),
    [router],
  );

  const handleGigPress = useCallback(
    (service: MarketplaceServiceSummary) => router.push({
      pathname: '/(client)/(hidden)/gig/[gigId]',
      params: { gigId: service.id, userId: service.userId },
    }),
    [router],
  );

  const handleSaveArtist = useCallback(
    (artistId: string) => {
      if (!user) {
        Alert.alert(
          "Login Required",
          "You need to be logged in to save artists. Would you like to log in now?",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Login", onPress: () => router.push("/auth") },
          ],
        );
        return;
      }

      if (isArtistSaved(artistId)) unsaveArtist(artistId);
      else saveArtist(artistId);
    },
    [isArtistSaved, saveArtist, unsaveArtist, user, router],
  );

  const handleShareService = useCallback((service: MarketplaceServiceSummary) => {
    setSelectedServiceForShare(service);
    setCaptureReady(false);
    setShareFormat("story");
    setShowShareModal(true);
  }, []);

  const applyFilters = useCallback(() => {
    setShowFilterModal(false);
    setSearchQuery(searchInput);
  }, [searchInput]);

  const handleClearFilters = useCallback(() => {
    setPriceMin("");
    setPriceMax("");
    setMinRating(0);
    setSelectedCity("");
    setSelectedCategory("All");
    setShowFilterModal(false);
  }, []);

  // ── Share helpers ─────────────────────────────────────────────────────────
  const notifyCaptureReady = useCallback(() => {
    const readiness = captureReadinessRef.current;
    if (!readiness.assetsReady || !readiness.layoutReady) return;
    setCaptureReady(true);
    if (readiness.timer) clearTimeout(readiness.timer);
    readiness.timer = null;
    readiness.resolve?.();
    readiness.resolve = null;
  }, []);

  const onCaptureAssetsReady = useCallback((format: ServiceImageFormat) => {
    if (format !== shareFormat) return;
    captureReadinessRef.current.assetsReady = true;
    notifyCaptureReady();
  }, [notifyCaptureReady, shareFormat]);

  const onCaptureLayout = useCallback((format: ServiceImageFormat) => {
    if (format !== shareFormat) return;
    captureReadinessRef.current.layoutReady = true;
    notifyCaptureReady();
  }, [notifyCaptureReady, shareFormat]);

  const generateServiceImage = async (format: ServiceImageFormat) => {
    if (!selectedServiceForShare) throw new Error("Aucun service sélectionné.");

    setCaptureReady(false);
    captureReadinessRef.current = {
      assetsReady: false,
      layoutReady: false,
      resolve: null,
      timer: null,
    };
    setShareFormat(format);
    setCaptureInstanceKey((current) => current + 1);

    await new Promise<void>((resolve, reject) => {
      const readiness = captureReadinessRef.current;
      readiness.resolve = resolve;
      readiness.timer = setTimeout(() => {
        readiness.resolve = null;
        reject(new Error("Le visuel n’a pas pu terminer son chargement."));
      }, 20000);
    });

    const captureView = captureTemplateRef.current;
    if (!captureView) throw new Error("Le visuel à partager n’est pas prêt.");
    return captureRef(captureTemplateRef, {
      format: "png",
      quality: 1,
      result: "tmpfile",
      width: 1080,
      height: format === "story" ? 1920 : 1350,
    });
  };

  const isShareCancellation = (error: unknown) =>
    error instanceof Error && /cancel|dismiss|abort/i.test(error.name + error.message);

  const withShareOperation = async (
    operation: (generatedUri: string | null) => Promise<void>,
    generateFormat?: ServiceImageFormat,
  ) => {
    if (shareOperationLockRef.current) return;
    shareOperationLockRef.current = true;
    setIsSharing(true);
    setIsGeneratingImage(Boolean(generateFormat));
    let generatedUri: string | null = null;

    try {
      if (generateFormat) generatedUri = await generateServiceImage(generateFormat);
      await operation(generatedUri);
    } catch (error) {
      if (!isShareCancellation(error)) {
        console.error("Service sharing failed:", error);
        Alert.alert(
          "Partage impossible",
          error instanceof Error ? error.message : "Une erreur inattendue est survenue.",
        );
      }
    } finally {
      if (generatedUri) releaseCapture(generatedUri);
      const readiness = captureReadinessRef.current;
      if (readiness.timer) clearTimeout(readiness.timer);
      readiness.timer = null;
      readiness.resolve = null;
      shareOperationLockRef.current = false;
      setIsGeneratingImage(false);
      setIsSharing(false);
    }
  };

  const runImageShare = (format: ServiceImageFormat) => withShareOperation(async (generatedUri) => {
    if (!selectedServiceForShare || !generatedUri) {
      throw new Error("Le fichier image n’a pas été généré.");
    }
    const caption = createServiceShareCaption(selectedServiceForShare);
    await shareServiceImage(generatedUri, caption, "system");
  }, format);

  const closeShareModal = useCallback(() => {
    if (shareOperationLockRef.current) return;
    setShowShareModal(false);
    setSelectedServiceForShare(null);
    setCaptureReady(false);
  }, []);

  const copyLink = () => withShareOperation(async () => {
    if (!selectedServiceForShare) return;
    const copied = await Clipboard.setStringAsync(createServiceShareLink(selectedServiceForShare));
    if (!copied) throw new Error("Le lien n’a pas pu être copié.");
    Alert.alert("Lien copié", "Le lien exact du service a été copié.");
  });

  // ── Memoized renderItem ───────────────────────────────────────────────────
  const renderServiceItem = useCallback(
    ({ item, index }: { item: MarketplaceServiceSummary; index: number }) => (
      <Animatable.View
        animation="fadeInUp"
        duration={350}
        delay={index < 7 ? index * 60 : 0}
        useNativeDriver
        onLayout={() => {
          if (index !== 0 || firstVisibleServiceLogKeyRef.current === serviceRequestKey) return;
          firstVisibleServiceLogKeyRef.current = serviceRequestKey;
          const requestTiming = serviceRequestStartedRef.current;
          if (__DEV__ && requestTiming?.requestKey === serviceRequestKey) {
            const navigationStartedAt = getSearchNavigationStartedAt();
            console.info("Marketplace first service card laid out", {
              durationMs: Date.now() - requestTiming.startedAt,
              navigationToFirstCardMs: navigationStartedAt === null
                ? null
                : Date.now() - navigationStartedAt,
            });
            clearSearchNavigationStartedAt();
          }
        }}
      >
        <ServiceCard
          service={item}
          onPress={handleGigPress}
          onShare={handleShareService}
          index={index}
          requestKey={serviceRequestKey}
          onImageLoad={index === 0 ? logFirstServiceImageLoad : undefined}
        />
      </Animatable.View>
    ),
    [handleGigPress, handleShareService, logFirstServiceImageLoad, serviceRequestKey],
  );

  const renderArtistItem = useCallback(
    ({ item }: { item: Artist }) => (
      <Animatable.View animation="fadeInUp" duration={350} useNativeDriver>
        <ArtistCard
          artist={item}
          onPress={handleArtistPress}
          onSave={handleSaveArtist}
          isSaved={isArtistSaved(item.id)}
        />
      </Animatable.View>
    ),
    [handleArtistPress, handleSaveArtist, isArtistSaved],
  );

  const keyExtractorService = useCallback(
    (item: any) => `svc-${item.userId || "u"}-${item.id}`,
    [],
  );

  const keyExtractorArtist = useCallback(
    (item: Artist) => `art-${item.id}`,
    [],
  );

  const ListFooter = useMemo(() => {
    if (loadingMore) {
      return (
        <View style={{ paddingVertical: 24, alignItems: "center" }}>
          <ActivityIndicator size="small" color={Theme.colors.primary} />
        </View>
      );
    }
    if (paginationError) {
      return (
        <TouchableOpacity onPress={loadMore} style={{ paddingVertical: 20, alignItems: 'center' }}>
          <Text style={{ color: Theme.colors.primary }}>{paginationError}</Text>
        </TouchableOpacity>
      );
    }
    const visibleCount = activeTab === 'services' ? services.length : artists.length;
    if (!hasMoreDisplay && visibleCount > 0) {
      return (
        <View style={styles.listEndContainer}>
          <View style={styles.listEndLine} />
          <Text style={styles.listEndText}>Fin des résultats</Text>
          <View style={styles.listEndLine} />
        </View>
      );
    }
    return undefined;
  }, [activeTab, artists.length, hasMoreDisplay, loadingMore, loadMore, paginationError, services.length]);

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
    <View style={styles.container}>
      {/* Subtle background decoration */}
      <View style={styles.bgDecor1} />
      <View style={styles.bgDecor2} />

      {/* Search Row */}
      <View style={styles.searchFilterRow}>
        <View style={styles.searchBarContainer}>
          <FontAwesomeIcon
            icon={faSearch}
            size={17}
            color="#94a3b8"
            style={styles.searchIcon}
          />
          <TextInput
            style={styles.searchInput}
            placeholder="Rechercher services, prestataires..."
            placeholderTextColor="#94a3b8"
            value={searchInput}
            onChangeText={(text) => {
              setSearchInput(text);
              setSearchQuery(text);
            }}
            onSubmitEditing={handleSearch}
            returnKeyType="search"
          />
          {searchInput ? (
            <TouchableOpacity
              onPress={clearSearch}
              style={styles.clearButton}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <FontAwesomeIcon icon={faXmark} size={15} color="#94a3b8" />
            </TouchableOpacity>
          ) : null}
        </View>
        <TouchableOpacity
          style={[
            styles.filterButton,
            (priceMin || priceMax || minRating > 0 || selectedCity) &&
              styles.filterButtonActive,
          ]}
          onPress={() => setShowFilterModal(true)}
        >
          <FontAwesomeIcon
            icon={faFilter}
            size={17}
            color={
              priceMin || priceMax || minRating > 0 || selectedCity
                ? "#ffffff"
                : Theme.colors.primary
            }
          />
        </TouchableOpacity>
      </View>

      {/* Category chips */}
      <View style={styles.categoryContainer}>
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          <TouchableOpacity
            style={[
              styles.categoryChip,
              selectedCategory === "All" && styles.categoryChipActive,
            ]}
            onPress={() => setSelectedCategory("All")}
          >
            <Text
              style={[
                styles.categoryChipText,
                selectedCategory === "All" && styles.categoryChipTextActive,
              ]}
            >
              Tout
            </Text>
          </TouchableOpacity>
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.name;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[
                  styles.categoryChip,
                  isSelected && styles.categoryChipActive,
                ]}
                onPress={() => setSelectedCategory(cat.name)}
              >
                <FontAwesomeIcon
                  icon={getIconByName(cat.icon)}
                  size={13}
                  color={isSelected ? "#ffffff" : "#64748b"}
                  style={styles.categoryIcon}
                />
                <Text
                  style={[
                    styles.categoryChipText,
                    isSelected && styles.categoryChipTextActive,
                  ]}
                >
                  {cat.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Tabs */}
      <View style={styles.tabsContainer}>
        <TouchableOpacity
          style={[styles.tab, activeTab === "services" && styles.activeTab]}
          onPress={() => setActiveTab("services")}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "services" }}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "services" && styles.activeTabText,
            ]}
          >
            Services
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tab, activeTab === "artists" && styles.activeTab]}
          onPress={() => setActiveTab("artists")}
          accessibilityRole="tab"
          accessibilityState={{ selected: activeTab === "artists" }}
        >
          <Text
            style={[
              styles.tabText,
              activeTab === "artists" && styles.activeTabText,
            ]}
          >
            Prestataires
          </Text>
        </TouchableOpacity>
      </View>

      {/* Lists */}
      {isLoading ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {[...Array(4)].map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </ScrollView>
      ) : activeTab === "services" ? (
        <View style={styles.listContainer}>
          {serviceResults.length > 0 ? (
            <FlatList
              keyboardShouldPersistTaps="handled"
              data={serviceResults}
              keyExtractor={keyExtractorService}
              renderItem={renderServiceItem}
              ListHeaderComponent={searchError ? (
                <TouchableOpacity
                  onPress={() => setRetryCount((count) => count + 1)}
                  style={{ paddingVertical: 10, alignItems: "center" }}
                >
                  <Text style={{ color: Theme.colors.primary }}>
                    {searchError} Tap to retry.
                  </Text>
                </TouchableOpacity>
              ) : undefined}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              onEndReached={loadMore}
              onEndReachedThreshold={0.5}
              removeClippedSubviews
              maxToRenderPerBatch={5}
              updateCellsBatchingPeriod={40}
              initialNumToRender={7}
              windowSize={7}
              ListFooterComponent={ListFooter}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={Theme.colors.primary}
                  colors={[Theme.colors.primary]}
                />
              }
            />
          ) : (
            <View style={styles.emptyContainer}>
              <Animatable.View animation="fadeInUp" duration={400}>
                <View style={styles.emptyIconWrap}>
                  <FontAwesomeIcon icon={faSearch} size={28} color="#c4c4c6" />
                </View>
                <Text style={styles.emptyTitle}>
                  {searchError ? 'Could not load services' : 'Aucun service trouvé'}
                </Text>
                <Text style={styles.emptyText}>
                  {searchError || "Essayez d'ajuster vos filtres ou votre recherche."}
                </Text>
                {searchError ? (
                  <TouchableOpacity onPress={() => setRetryCount((count) => count + 1)}>
                    <Text style={styles.emptyText}>Retry</Text>
                  </TouchableOpacity>
                ) : undefined}
              </Animatable.View>
            </View>
          )}
        </View>
      ) : (
        <View style={styles.listContainer}>
          {artistResults.length > 0 ? (
            <FlatList
              keyboardShouldPersistTaps="handled"
              data={artistResults}
              keyExtractor={keyExtractorArtist}
              renderItem={renderArtistItem}
              contentContainerStyle={styles.listContent}
              showsVerticalScrollIndicator={false}
              onEndReached={loadMore}
              onEndReachedThreshold={0.5}
              ListFooterComponent={ListFooter}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={Theme.colors.primary}
                  colors={[Theme.colors.primary]}
                />
              }
            />
          ) : (
            <View style={styles.emptyContainer}>
              <Animatable.View animation="fadeInUp" duration={400}>
                <View style={styles.emptyIconWrap}>
                  <FontAwesomeIcon icon={faUser} size={28} color="#c4c4c6" />
                </View>
                <Text style={styles.emptyTitle}>
                  {searchError ? 'Could not load artists' : 'Aucun prestataire trouvé'}
                </Text>
                <Text style={styles.emptyText}>
                  {searchError || "Essayez d'ajuster vos filtres ou votre recherche."}
                </Text>
                {searchError ? (
                  <TouchableOpacity onPress={() => setRetryCount((count) => count + 1)}>
                    <Text style={styles.emptyText}>Retry</Text>
                  </TouchableOpacity>
                ) : null}
              </Animatable.View>
            </View>
          )}
        </View>
      )}

      {/* ── Filter Modal ──────────────────────────────────────────────────── */}
      {showFilterModal && (
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView
            style={styles.filterKeyboardAvoiding}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={Platform.OS === "ios" ? insets.top : 0}
          >
            <View style={[
              styles.filterModalContent,
              { paddingBottom: Math.max(24, 16 + (insets?.bottom || 0)) },
            ]}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.filterScrollContent}
            >
            <View style={styles.filterModalHandle} />
            <View style={styles.filterModalHeader}>
              <Text style={styles.filterModalTitle}>Filtres</Text>
              <TouchableOpacity onPress={() => setShowFilterModal(false)}>
                <View style={styles.modalCloseBtn}>
                  <FontAwesomeIcon icon={faXmark} size={18} color="#475569" />
                </View>
              </TouchableOpacity>
            </View>

            <Text style={styles.filterLabel}>Fourchette de prix (MAD)</Text>
            <View style={styles.priceInputs}>
              <TextInput
                style={styles.priceInput}
                placeholder="Min"
                placeholderTextColor="#94a3b8"
                keyboardType="numeric"
                value={priceMin}
                onChangeText={setPriceMin}
              />
              <View style={styles.priceDivider}>
                <Text style={styles.priceSeparator}>–</Text>
              </View>
              <TextInput
                style={styles.priceInput}
                placeholder="Max"
                placeholderTextColor="#94a3b8"
                keyboardType="numeric"
                value={priceMax}
                onChangeText={setPriceMax}
              />
            </View>

            <Text style={styles.filterLabel}>Note minimale</Text>
            <View style={styles.ratingOptions}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity
                  key={star}
                  onPress={() => setMinRating((r) => (r === star ? 0 : star))}
                  style={styles.ratingStar}
                >
                  <FontAwesomeIcon
                    icon={faStar}
                    size={28}
                    color={star === minRating ? "#f59e0b" : "#e2e8f0"}
                  />
                </TouchableOpacity>
              ))}
              {minRating > 0 && (
                <Text style={styles.ratingLabel}>{minRating}★</Text>
              )}
            </View>

            <Text style={styles.filterLabel}>Région</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.cityScroll}
            >
              {[
                "Tanger-Tétouan-Al Hoceïma",
                "L'Oriental",
                "Fès-Meknès",
                "Rabat-Salé-Kénitra",
                "Béni Mellal-Khénifra",
                "Casablanca-Settat",
                "Marrakech-Safi",
                "Drâa-Tafilalet",
                "Souss-Massa",
                "Guelmim-Oued Noun",
                "Laâyoune-Sakia El Hamra",
                "Dakhla-Oued Ed-Dahab",
              ].map((region) => (
                <TouchableOpacity
                  key={region}
                  style={[
                    styles.cityChip,
                    selectedCity === region && styles.cityChipActive,
                  ]}
                  onPress={() =>
                    setSelectedCity((c) => (c === region ? "" : region))
                  }
                >
                  <Text
                    style={[
                      styles.cityChipText,
                      selectedCity === region && styles.cityChipTextActive,
                    ]}
                  >
                    {region}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              style={[
                styles.applyFilterButton,
                { marginBottom: 8 + (insets?.bottom || 0) },
              ]}
              onPress={applyFilters}
            >
              <Text style={styles.applyFilterText}>Appliquer les filtres</Text>
            </TouchableOpacity>
            </ScrollView>
            <TouchableOpacity
              style={styles.clearFilterButton}
              onPress={handleClearFilters}
            >
              <Text style={styles.clearFilterText}>Tout effacer</Text>
            </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </View>
      )}

      {/* ── Share Modal ───────────────────────────────────────────────────── */}
      {showShareModal && selectedServiceForShare && (
        <Animatable.View
          animation="fadeIn"
          duration={250}
          style={[
            styles.modalBackdrop,
            {
              bottom: 72 + Math.max(insets.bottom, Platform.OS === "ios" ? 20 : 8),
            },
          ]}
        >
          <Animatable.View
            animation="slideInUp"
            duration={350}
            style={styles.shareModalContent}
          >
            <View>
              {/* Header */}
              <View style={styles.filterModalHandle} />
              <View style={styles.filterModalHeader}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <View style={styles.shareModalIconBg}>
                    <FontAwesomeIcon
                      icon={faShare}
                      size={16}
                      color={Theme.colors.primary}
                    />
                  </View>
                  <View>
                    <Text style={styles.filterModalTitle}>Partager</Text>
                    <Text style={styles.shareModalSubtitle} numberOfLines={1}>
                      {selectedServiceForShare.title || "Service InEvent"}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={closeShareModal}
                  disabled={isSharing}
                >
                  <FontAwesomeIcon icon={faXmark} size={18} color="#475569" />
                </TouchableOpacity>
              </View>

              <View style={styles.sharePreviewRow}>
                <View
                  style={[
                    styles.storyPreviewOuter,
                    shareFormat === "post" && styles.postPreviewOuter,
                  ]}
                >
                  <View
                    style={[
                      styles.storyPreviewScaled,
                      shareFormat === "post" && styles.postPreviewScaled,
                    ]}
                  >
                    <StoryImageTemplate
                      service={selectedServiceForShare}
                      format={shareFormat}
                    />
                  </View>
                  {isGeneratingImage && (
                    <View style={styles.previewGenOverlay}>
                      <ActivityIndicator size="small" color="#ffffff" />
                    </View>
                  )}
                </View>

                <View style={styles.shareControls}>
                  <Text style={styles.shareOptionsLabel}>Format</Text>
                  <View style={styles.shareFormatSwitch}>
                    {(["post", "story"] as const).map((format) => (
                      <TouchableOpacity
                        key={format}
                        style={[
                          styles.shareFormatOption,
                          shareFormat === format && styles.shareFormatOptionActive,
                        ]}
                        onPress={() => setShareFormat(format)}
                        disabled={isSharing}
                        activeOpacity={0.8}
                      >
                        <Text
                          style={[
                            styles.shareFormatText,
                            shareFormat === format && styles.shareFormatTextActive,
                          ]}
                        >
                          {format === "post" ? "Post" : "Story"}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <Text style={styles.captureStatus}>
                    {isGeneratingImage
                      ? captureReady ? "Visuel prêt" : "Préparation…"
                      : shareFormat === "post" ? "1080 × 1350 px" : "1080 × 1920 px"}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.primaryShareButton, isSharing && styles.shareButtonDisabled]}
                onPress={() => runImageShare(shareFormat)}
                disabled={isSharing}
                activeOpacity={0.85}
              >
                {isSharing ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <FontAwesomeIcon icon={faShare} size={15} color="#fff" />
                )}
                <Text style={styles.primaryShareText}>
                  {isGeneratingImage ? "Préparation…" : "Partager l’image"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.copyLinkButton}
                onPress={copyLink}
                disabled={isSharing}
                activeOpacity={0.75}
              >
                <Text style={styles.copyLinkText}>Copier le lien du service</Text>
              </TouchableOpacity>
            </View>
          </Animatable.View>
        </Animatable.View>
      )}

      {/* Offscreen capture container */}
      {showShareModal && selectedServiceForShare && (
        <View style={styles.offscreenCapture} pointerEvents="none">
          <StoryImageTemplate
            key={`${selectedServiceForShare.id}:${captureInstanceKey}`}
            service={selectedServiceForShare}
            format={shareFormat}
            captureRef={captureTemplateRef}
            onAssetsReady={onCaptureAssetsReady}
            onLayout={onCaptureLayout}
          />
        </View>
      )}
    </View>
    </TouchableWithoutFeedback>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFF0",
  },

  // Background decoration
  bgDecor1: {
    position: "absolute",
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(79,70,229,0.045)",
    top: -80,
    right: -80,
    zIndex: 0,
  },
  bgDecor2: {
    position: "absolute",
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: "rgba(16,185,129,0.04)",
    bottom: 200,
    left: -60,
    zIndex: 0,
  },

  // Search Row
  searchFilterRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#FFFFF0",
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
    zIndex: 2,
  },
  searchBarContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFF0",
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 46,
    marginRight: 10,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  searchIcon: { marginRight: 10 },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: "#042C57",
    backgroundColor: "transparent",
  },
  clearButton: { padding: 2 },
  filterButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  filterButtonActive: {
    backgroundColor: Theme.colors.primary,
    borderColor: Theme.colors.primary,
  },

  // Categories
  categoryContainer: {
    backgroundColor: "#FFFFF0",
    paddingBottom: 10,
    zIndex: 2,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  categoryScroll: {
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: "#FFFFF0",
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  categoryChipActive: {
    backgroundColor: "#042C57",
    borderColor: "#042C57",
  },
  categoryChipText: { fontSize: 13, fontWeight: "500", color: "#64748b" },
  categoryChipTextActive: { color: "#ffffff" },
  categoryIcon: { marginRight: 5 },

  // Tabs
  tabsContainer: {
    flexDirection: "row",
    backgroundColor: "#FFFFF0",
    paddingHorizontal: 20,
    paddingVertical: 0,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    zIndex: 2,
  },
  tab: {
    width: "50%",
    flexGrow: 0,
    flexShrink: 0,
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 2.5,
    borderBottomColor: "transparent",
  },
  activeTab: { borderBottomColor: Theme.colors.primary },
  tabText: { fontSize: 14, fontWeight: "500", color: "#94a3b8" },
  activeTabText: { color: Theme.colors.primary, fontWeight: "700" },

  // Lists
  listContainer: { flex: 1 },
  listContent: { padding: 16, paddingBottom: 110 },

  // Service Card
  serviceCard: {
    backgroundColor: "#FFFFF0",
    borderRadius: 20,
    overflow: "hidden",
    marginBottom: 14,
    shadowColor: "#042C57",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 5,
    borderWidth: 1,
    borderColor: "rgba(226,232,240,0.8)",
  },
  serviceImageContainer: {
    width: "100%",
    height: 148,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  serviceImage: { width: "100%", height: "100%", resizeMode: "cover" },
  serviceImagePlaceholder: {
    position: "absolute",
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  imageGradientOverlay: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    height: 56,
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  categoryBadge: {
    position: "absolute",
    top: 10,
    left: 10,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#ffffff",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  priceBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  priceBadgeText: { fontSize: 12, fontWeight: "700", color: "#ffffff" },
  serviceContent: { padding: 14 },
  serviceTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#042C57",
    marginBottom: 4,
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },
  locationText: { fontSize: 12, color: "#94a3b8" },
  serviceDescription: {
    fontSize: 13,
    color: "#64748b",
    lineHeight: 19,
    marginBottom: 12,
  },
  cardFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ratingPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fef9f0",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: "#fef3c7",
  },
  ratingPillText: { fontSize: 13, fontWeight: "700", color: "#92400e" },
  ordersText: { fontSize: 11, color: "#b45309" },
  cardActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  shareIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  viewButton: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 10,
    paddingHorizontal: 14,
    height: 34,
  },
  viewButtonText: { fontSize: 13, fontWeight: "700", color: "#ffffff" },

  // Empty
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 40,
  },
  emptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
    alignSelf: "center",
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#042C57",
    textAlign: "center",
    marginBottom: 8,
  },
  emptyText: {
    fontSize: 14,
    color: "#64748b",
    textAlign: "center",
    lineHeight: 21,
  },

  // List end
  listEndContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 24,
    gap: 10,
  },
  listEndLine: { flex: 1, height: 1, backgroundColor: "#e2e8f0" },
  listEndText: { fontSize: 12, color: "#cbd5e1", letterSpacing: 1 },

  // Modal shared
  modalBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(15,23,42,0.55)",
    justifyContent: "flex-end",
    zIndex: 1000,
  },
  filterKeyboardAvoiding: {
    flex: 1,
    justifyContent: "flex-end",
  },
  filterModalHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#e2e8f0",
    alignSelf: "center",
    marginBottom: 16,
  },
  filterModalContent: {
    backgroundColor: "#FFFFF0",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 44,
    maxHeight: "90%",
  },
  filterScrollContent: {
    paddingBottom: 4,
  },
  filterModalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  filterModalTitle: { fontSize: 18, fontWeight: "800", color: "#042C57" },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
  },
  filterLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: "#042C57",
    marginBottom: 10,
    marginTop: 18,
  },
  priceInputs: { flexDirection: "row", alignItems: "center", gap: 10 },
  priceInput: {
    flex: 1,
    backgroundColor: "#FFFFF0",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#042C57",
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  priceDivider: {
    width: 24,
    alignItems: "center",
  },
  priceSeparator: { fontSize: 16, color: "#94a3b8" },
  ratingOptions: { flexDirection: "row", alignItems: "center", gap: 4 },
  ratingStar: { padding: 2 },
  ratingLabel: {
    fontSize: 13,
    color: "#f59e0b",
    fontWeight: "600",
    marginLeft: 8,
  },
  cityScroll: { marginBottom: 4 },
  cityChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: "#FFFFF0",
    marginRight: 8,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cityChipActive: {
    backgroundColor: "#042C57",
    borderColor: "#042C57",
  },
  cityChipText: { fontSize: 13, fontWeight: "500", color: "#64748b" },
  cityChipTextActive: { color: "#ffffff" },
  applyFilterButton: {
    backgroundColor: "#042C57",
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 24,
  },
  applyFilterText: { fontSize: 15, fontWeight: "700", color: "#ffffff" },
  clearFilterButton: {
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 8,
  },
  clearFilterText: { fontSize: 14, fontWeight: "500", color: "#94a3b8" },

  // Share Modal
  shareModalContent: {
    backgroundColor: "#FFFFF0",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
    maxHeight: "88%",
  },
  shareModalIconBg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(79,70,229,0.1)",
    justifyContent: "center",
    alignItems: "center",
  },
  shareModalSubtitle: { fontSize: 12, color: "#94a3b8", marginTop: 2 },
  shareOptionsLabel: {
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    marginBottom: 8,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  sharePreviewRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 20,
    marginTop: 8,
    marginBottom: 18,
  },
  shareControls: { minWidth: 130 },
  shareFormatSwitch: {
    flexDirection: "row",
    borderRadius: 10,
    padding: 3,
    backgroundColor: "#f1f5f9",
  },
  shareFormatOption: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 9,
    borderRadius: 8,
  },
  shareFormatOptionActive: { backgroundColor: "#ffffff", elevation: 1 },
  shareFormatText: { fontSize: 13, fontWeight: "600", color: "#64748b" },
  shareFormatTextActive: { color: "#042C57" },
  storyPreviewOuter: {
    width: 140,
    height: 249,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#042C57",
    position: "relative",
  },
  storyPreviewScaled: {
    width: 1080,
    height: 1920,
    transform: [{ scale: 140 / 1080 }],
    transformOrigin: "top left",
  },
  postPreviewOuter: { height: 175 },
  postPreviewScaled: { height: 1350 },
  captureStatus: { color: "#94a3b8", fontSize: 11, marginTop: 10 },
  primaryShareButton: {
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: "#042C57",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  shareButtonDisabled: { opacity: 0.65 },
  primaryShareText: { color: "#ffffff", fontSize: 14, fontWeight: "700" },
  copyLinkButton: { alignItems: "center", paddingVertical: 14 },
  copyLinkText: { color: "#475569", fontSize: 13, fontWeight: "600" },
  previewGenOverlay: {
    position: "absolute",
    inset: 0,
    backgroundColor: "rgba(0,0,0,0.65)",
    justifyContent: "center",
    alignItems: "center",
  },

  // Offscreen capture
  offscreenCapture: {
    position: "absolute",
    left: -2000,
    top: 0,
  },
});
