import { useApp } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { useRouter } from 'expo-router';
import { FEATURES_HOME_HREF } from '@/src/components/client/features/FeaturePageLayout';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Animated,
    Dimensions,
    RefreshControl,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { fetchServices } from '../../../src/api';
import { fetchArtistCountFromFirebase } from '../../../src/firebase/artistsService';
import { fetchAllTickets } from '../../../src/firebase/clientTicketsService';
import { fetchMarketplaceServiceCountFromFirebase } from '../../../src/firebase/fetchAllServices';
import { searchMarketplace } from '../../../src/firebase/marketplaceSearchService';
import { fetchHomeTicketData } from '../../../src/utils/homeTicketData';
import { useMarketplaceStore } from '../../../stores/useMarketplaceStore';

const { width } = Dimensions.get('window');

interface Service {
  id: string | number;
  title: string;
  available: string;
  location: string;
  reviews: string;
  orders: string;
  price: string;
  image?: string;
  cover?: string;
}

interface Artist {
  id: string | number;
  name: string;
  description: string;
  specialty: string;
  rating: number;
  image: string;
}

interface NavigationItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  colors: [string, string];
  onPress: () => void;
  badge?: boolean;
}

export default function EventApp() {
  const scrollViewRef = useRef<ScrollView>(null);
  const homeMountedAtRef = useRef(Date.now());
  const firstHomeContentLayoutLoggedRef = useRef(false);
  const [homeContentVisible, setHomeContentVisible] = useState(false);
  const { user } = useAuth();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');

  const artists = [
    {
      id: 1,
      name: 'Alex Morgan',
      description: 'Professional wedding & event photographer with 8+ years experience',
      specialty: 'Photography',
      rating: 4.8,
      image: 'https://via.placeholder.com/300'
    },
    {
      id: 2,
      name: 'DJ Maximus',
      description: 'Top-rated DJ specializing in weddings and corporate events',
      specialty: 'Music',
      rating: 4.9,
      image: 'https://via.placeholder.com/300'
    },
    {
      id: 3,
      name: 'Creative Caterers',
      description: 'Award-winning catering service with gourmet cuisine',
      specialty: 'Catering',
      rating: 4.7,
      image: 'https://via.placeholder.com/300'
    }
  ];

  const [realArtistCount, setRealArtistCount] = useState(0);
  const [realTickets, setRealTickets] = useState<any[]>([]);
  const [eventCount, setEventCount] = useState<number>(0);
  const [artistCount, setArtistCount] = useState<number>(artists.length);
  const [realServices, setRealServices] = useState<Service[]>([]);
  const [topTickets, setTopTickets] = useState<any[]>([]);
  const [homeSearchServices, setHomeSearchServices] = useState<any[]>([]);
  const [homeSearchLoading, setHomeSearchLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { serviceCount, setServiceCount } = useMarketplaceStore();
  const { savedArtists, getSavedArtists } = useApp();
  
  // Animated values
  const [animatedValues] = useState(() => ({
    scale: new Animated.Value(1),
    press: new Animated.Value(1),
    navigation: new Animated.Value(0),
    cards: Array(5).fill(0).map(() => new Animated.Value(0)),
    wiggle: new Animated.Value(0),
    pulse: new Animated.Value(1),
  }));

  const matchingHomeServices = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];

    return homeSearchServices
      .filter(service => [
        service.title,
        service.name,
        service.serviceTitle,
        service.location,
        service.city,
        service.category,
        service.description,
        service.artistName,
        service.providerName,
      ].filter(Boolean).join(' ').toLowerCase().includes(query))
      .slice(0, 5);
  }, [homeSearchServices, searchQuery]);

  // Navigation items with proper hooks
  const navigationItems = useMemo<NavigationItem[]>(() => [
    {
      id: 'features',
      title: 'Features',
      subtitle: 'Explore all',
      icon: 'grid',
      colors: ['#4c4ec7', '#4c4ec7'] as [string, string],
      onPress: () => router.navigate(FEATURES_HOME_HREF),
    },
    {
      id: 'events',
      title: 'Marketplace',
      subtitle: 'Discover amazing',
      icon: 'calendar',
      colors: ['#4c4ec7', '#4c4ec7'] as [string, string],
      onPress: () => router.navigate('/(client)/(tabs)/search'),
    },
    {
      id: 'artists',
      title: 'Artists',
      subtitle: 'Meet creators',
      icon: 'users',
      colors: ['#4c4ec7', '#4c4ec7'] as [string, string],
      onPress: () => {
        if (!user) {
          router.replace('/auth');
          return;
        }
        router.push('/(client)/(hidden)/saved-artists');
      },
    },
    {
      id: 'tickets',
      title: 'Tickets',
      subtitle: 'Book now',
      icon: 'tag',
      colors: ['#4c4ec7', '#4c4ec7'] as [string, string],
      onPress: () => router.navigate('/(client)/(tabs)/tickets'),
    },
  ], [router]);

  // Animation setup
  useEffect(() => {
    const cardAnimations = animatedValues.cards.map((anim, index) =>
      Animated.spring(anim, {
        toValue: 1,
        useNativeDriver: true,
        delay: index * 100,
        damping: 15,
        mass: 0.8,
        stiffness: 100,
      })
    );

    Animated.parallel([
      Animated.spring(animatedValues.navigation, {
        toValue: 1,
        useNativeDriver: true,
        damping: 12,
        mass: 0.9,
        stiffness: 100,
      }),
      ...cardAnimations,
    ]).start();

    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(animatedValues.pulse, {
          toValue: 1.2,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(animatedValues.pulse, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    );
    pulseAnimation.start();

    return () => pulseAnimation.stop();
  }, []);

  // Enhanced navigation item renderer with better animations
  const renderNavItem = (item: NavigationItem, index: number) => {
    const cardAnim = animatedValues.cards[index];

    const scale = cardAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0.8, 1],
    });

    const opacity = cardAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 1],
    });

    const translateY = cardAnim.interpolate({
      inputRange: [0, 1],
      outputRange: [30, 0],
    });

    const handlePress = () => {
      // Enhanced press animation with haptic feedback
      Animated.sequence([
        Animated.timing(animatedValues.press, {
          toValue: 0.95,
          duration: 100,
          useNativeDriver: true,
        }),
        Animated.spring(animatedValues.press, {
          toValue: 1,
          useNativeDriver: true,
          damping: 8,
          mass: 0.5,
        }),
      ]).start();

      item.onPress();
    };

    return (
      <Animated.View
        key={item.id}
        style={[
          styles.navItem,
          {
            transform: [{ scale }, { translateY }],
            opacity,
          },
        ]}
      >
        <TouchableOpacity
          style={styles.navItemContent}
          onPress={handlePress}
          activeOpacity={0.8}
        >
          {/* Enhanced gradient background */}
          <View style={[styles.navItemGradient, {
            backgroundColor: item.colors[0],
          }]}>
            {/* Glassmorphism overlay */}
            <View style={styles.glassmorphismOverlay} />

            {/* Main icon */}
            <View style={styles.navIconContainer}>
              <Icon name={item.icon} size={28} color="#fff" />
            </View>

            {/* Enhanced badge with pulse animation */}
            {item.badge && (
              <Animated.View
                style={[
                  styles.enhancedBadge,
                  { transform: [{ scale: animatedValues.pulse }] }
                ]}
              >
                <Text style={styles.badgeText}>New</Text>
                <View style={styles.badgePulse} />
              </Animated.View>
            )}

            {/* Floating particles effect */}
            <View style={styles.particleContainer}>
              <View style={[styles.particle, styles.particle1]} />
              <View style={[styles.particle, styles.particle2]} />
              <View style={[styles.particle, styles.particle3]} />
            </View>
          </View>

          {/* Enhanced text section */}
          <View style={styles.navTextContainer}>
            <Text style={styles.navItemLabel}>{item.title}</Text>
            {item.subtitle && (
              <Text style={styles.navItemSubtitle}>{item.subtitle}</Text>
            )}
          </View>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  // Enhanced navigation item renderer with better animations
  type StarRatingProps = { rating: number; count?: number; size?: number };
  const StarRating: React.FC<StarRatingProps> = ({ rating, count = 5, size = 14 }) => {
    const stars = [];
    for (let i = 1; i <= count; i++) {
      stars.push(
        <Icon
          key={i}
          name={i <= Math.round(rating) ? 'star' : 'star-o'}
          size={size}
          color="#f59e0b"
          style={{ marginRight: 2 }}
        />
      );
    }
    return <View style={{ flexDirection: 'row', alignItems: 'center' }}>{stars}</View>;
  };

  // Transform service data to prioritize cover image
  const transformServiceData = (service: any) => ({
    ...service,
    image: service.cover || service.image || (Array.isArray(service.images) && service.images.length > 0 ? service.images[0] : null),
  });

  const handleOpenHomeService = (serviceId: string | number, userId?: string) => {
    router.push({
      pathname: '/(client)/(hidden)/gig/[gigId]',
      params: {
        gigId: String(serviceId),
        ...(userId ? { userId } : {}),
      },
    });
  };

  const renderServiceCard = (service: any, index: number) => {
    const transformedService = transformServiceData(service);
    const gradientIndex = index % 2;
    return (
      <TouchableOpacity
        key={service.id}
        style={styles.enhancedServiceCard}
        onPress={() => handleOpenHomeService(service.id, service.userId || service.artistId)}
        activeOpacity={0.95}
      >
        <View style={styles.serviceCardHeader}>
          <View style={[styles.serviceImageContainer, { backgroundColor: ['#4C4EC7', '#042C57'][gradientIndex] }]}>
            {transformedService.image && typeof transformedService.image === 'string' && transformedService.image.startsWith('http') ? (
              <View style={{ width: '100%', height: '100%', borderRadius: 20, overflow: 'hidden' }}>
                <Animated.Image
                  source={{ uri: transformedService.image }}
                  style={{ width: '100%', height: '100%', borderRadius: 20 }}
                  resizeMode="cover"
                  onError={() => {}}
                />
              </View>
            ) : (
              <Icon name="package" size={20} color="#ffffff" />
            )}
            <View style={styles.serviceCardOverlay} />
          </View>
          <View style={styles.servicePriceBadge}>
            <Text style={styles.servicePriceText}>{service.price}</Text>
          </View>
          <View style={styles.serviceAvailabilityBadge}>
            <View style={[styles.availabilityDot, {
              backgroundColor: service.available === 'Available' ? '#04F188' : '#f59e0b'
            }]} />
            <Text style={styles.availabilityText}>{service.available}</Text>
          </View>
        </View>
        <View style={styles.enhancedServiceDetails}>
          <Text style={styles.enhancedServiceTitle}>{service.title}</Text>
          <View style={styles.serviceMetrics}>
            <View style={styles.serviceMetric}>
              <Icon name="map-pin" size={12} color="#6b7280" />
              <Text style={styles.serviceMetricText}>{service.location}</Text>
            </View>
            <View style={styles.serviceMetric}>
              <Icon name="star" size={12} color="#f59e0b" />
              <Text style={styles.serviceMetricText}>{service.reviews}</Text>
            </View>
            <View style={styles.serviceMetric}>
              <Icon name="shopping-bag" size={12} color="#6b7280" />
              <Text style={styles.serviceMetricText}>{service.orders}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // Enhanced artist card renderer
  const renderArtistCard = (artist: Artist, index: number) => {
    const gradientIndex = index % 2;

    return (
<TouchableOpacity
  key={artist.id}
  style={styles.enhancedArtistCard}
  activeOpacity={0.95}
  onPress={() => {
  if (!user) {
    router.replace('/auth');
    return;
  }

  router.push({
    pathname: '/(client)/(hidden)/artist',
    params: { artistId: artist.id.toString() },
  });
}}
>
        <View style={styles.artistCardHeader}>
          <View style={[styles.artistImageContainer, { backgroundColor: ['#4C4EC7', '#042C57'][gradientIndex] }]}>
            <Icon name="user" size={24} color="#ffffff" />
            <View style={styles.artistCardOverlay} />
          </View>
          <View style={styles.artistRatingBadge}>
            <Icon name="star" size={12} color="#f59e0b" />
            <Text style={styles.artistRatingText}>
              {Number(artist.rating) > 0 ? Number(artist.rating).toFixed(1) : "New"}
            </Text>
          </View>
        </View>

        <View style={styles.enhancedArtistContent}>
          <View style={styles.artistTitleSection}>
            <Text style={styles.enhancedArtistName}>{artist.name}</Text>
            <View style={styles.artistSpecialtyBadge}>
              <Text style={styles.artistSpecialtyText}>{artist.specialty}</Text>
            </View>
          </View>

          <Text style={styles.enhancedArtistDescription}>{artist.description}</Text>

          <TouchableOpacity style={styles.enhancedContactButton}>
            <Icon name="message-circle" size={16} color="#fff" style={styles.contactButtonIcon} />
            <Text style={styles.contactButtonText}>Contact</Text>
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  // Enhanced ticket card renderer
  const renderTicketCard = (ticket: any, index: number) => {
    return (
      <TouchableOpacity
        key={ticket.id}
        style={styles.enhancedTrendingCard}
        onPress={() => router.push({ pathname: '/(client)/(hidden)/ticket/[ticket]', params: { ticket: ticket.id.toString() } })}
        activeOpacity={0.95}
      >
        <View style={[
          styles.trendingImageContainer,
          { backgroundColor: ['#4C4EC7', '#042C57'][index % 2] }
        ]}>
          <Icon name="calendar" size={24} color="#ffffff" />
          <View style={styles.trendingCardOverlay} />
        </View>
        <View style={styles.enhancedTrendingContent}>
          <Text style={styles.enhancedTrendingTitle}>{ticket.title}</Text>
          <View style={styles.trendingInfo}>
            <Icon name="map-pin" size={12} color="#6b7280" />
            <Text style={styles.trendingInfoText}>{ticket.venue}, {ticket.city}</Text>
          </View>
          <View style={styles.enhancedTrendingPrice}>
            <Text style={styles.trendingPriceText}>{ticket.price} MAD</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const handleFirstHomeContentLayout = () => {
    if (firstHomeContentLayoutLoggedRef.current) return;
    firstHomeContentLayoutLoggedRef.current = true;
    if (__DEV__) {
      console.info('Home first KPI laid out', {
        durationMs: Date.now() - homeMountedAtRef.current,
        eventCount,
        artistCount,
        serviceCount,
      });
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => setHomeContentVisible(true));
    });
  };

  useEffect(() => {
    if (__DEV__) console.info('Home mounted');
  }, []);

  useEffect(() => {
    if (!homeContentVisible) return;
    let cancelled = false;
    const fetchStartedAt = Date.now();
    if (__DEV__) {
      console.info('Home ticket fetch started', {
        durationSinceMountMs: fetchStartedAt - homeMountedAtRef.current,
      });
    }

    void fetchHomeTicketData(fetchAllTickets)
      .then(({ tickets, eventCount: ticketCount, topTickets: trendingTickets }) => {
        if (__DEV__) {
          console.info('Home ticket fetch completed', {
            durationMs: Date.now() - fetchStartedAt,
            ticketCount: tickets.length,
          });
        }
        if (cancelled) return;
        setRealTickets(tickets);
        setEventCount(ticketCount);
        setTopTickets(trendingTickets);
      })
      .catch((error) => {
        console.error('Error fetching Home tickets:', error);
        if (!cancelled) {
          setRealTickets([]);
          setEventCount(0);
          setTopTickets([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [homeContentVisible]);

  useEffect(() => {
    if (!homeContentVisible) return;
    let cancelled = false;
    const deferredRequestsStartedAt = Date.now();
    if (__DEV__) {
      console.info('Home deferred data requests started', {
        durationSinceMountMs: deferredRequestsStartedAt - homeMountedAtRef.current,
      });
    }

    const artistCountStartedAt = Date.now();
    fetchArtistCountFromFirebase()
      .then((count) => {
        if (__DEV__) {
          console.info('Home artist count completed', {
            durationMs: Date.now() - artistCountStartedAt,
            artistCount: count,
          });
        }
        if (!cancelled) setRealArtistCount(count);
      })
      .catch((error) => {
        console.error('Error fetching Firebase artist count:', error);
      });

    const serviceCountStartedAt = Date.now();
    fetchMarketplaceServiceCountFromFirebase()
      .then((count) => {
        if (__DEV__) {
          console.info('Home service count completed', {
            durationMs: Date.now() - serviceCountStartedAt,
            serviceCount: count,
          });
        }
        if (!cancelled) setServiceCount(count);
      })
      .catch((error) => {
        console.error('Error fetching Firebase marketplace service count:', error);
      });

    return () => {
      cancelled = true;
    };
  }, [homeContentVisible, setServiceCount]);

  useEffect(() => {
    const savedCount = getSavedArtists().length;
    setArtistCount(savedCount > 0 ? savedCount : (realArtistCount || artists.length));
  }, [savedArtists, realArtistCount, getSavedArtists, artists.length]);

  // Load only matching service summaries when the Home search is used.
  useEffect(() => {
    const query = searchQuery.trim();
    if (!query) {
      setHomeSearchServices([]);
      setHomeSearchLoading(false);
      return;
    }

    let cancelled = false;
    setHomeSearchLoading(true);
    const timeout = setTimeout(() => {
      searchMarketplace<any>({ kind: 'services', query, pageSize: 5 })
        .then((response) => {
          if (!cancelled) setHomeSearchServices(response.results);
        })
        .catch((error) => {
          console.warn('Failed to search Home services:', error);
          if (!cancelled) setHomeSearchServices([]);
        })
        .finally(() => {
          if (!cancelled) setHomeSearchLoading(false);
        });
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [searchQuery]);

  // Load nonessential service cards only after the Home content has appeared.
  useEffect(() => {
    if (!homeContentVisible) return;
    let cancelled = false;
    const fetchStartedAt = Date.now();
    if (__DEV__) {
      console.info('Home service fetch started', {
        durationSinceMountMs: fetchStartedAt - homeMountedAtRef.current,
      });
    }
    fetchServices()
      .then(services => {
        if (__DEV__) {
          console.info('Home service fetch completed', {
            durationMs: Date.now() - fetchStartedAt,
            serviceCount: Array.isArray(services) ? services.length : 0,
          });
        }
        if (!cancelled && Array.isArray(services)) {
          // Shuffle services for randomness
          const shuffled = services.sort(() => 0.5 - Math.random());
          setRealServices(shuffled);
        } else if (!cancelled) {
          console.error('Services is not an array:', services);
          setRealServices([]);
        }
      })
      .catch(error => {
        console.error('Error fetching services:', error);
        if (!cancelled) setRealServices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [homeContentVisible]);

  const onRefresh = async () => {
    setRefreshing(true);
    void fetchMarketplaceServiceCountFromFirebase()
      .then(setServiceCount)
      .catch((error) => {
        console.error('Error refreshing Firebase marketplace service count:', error);
      });
    try {
      const [servicesData, ticketsData] = await Promise.all([
        fetchServices(),
        fetchAllTickets(),
      ]);
      if (Array.isArray(servicesData)) {
        const shuffled = servicesData.sort(() => 0.5 - Math.random());
        setRealServices(shuffled);
      }
      if (Array.isArray(ticketsData)) {
        setRealTickets(ticketsData);
        setEventCount(ticketsData.length);
        const sorted = [...ticketsData].sort((a: any, b: any) => {
          if (typeof b.availableTickets === 'number' && typeof a.availableTickets === 'number') {
            return b.availableTickets - a.availableTickets;
          }
          return (Number(b.id) || 0) - (Number(a.id) || 0);
        });
        setTopTickets(sorted.slice(0, 8));
      }
      try {
        const artistCount = await fetchArtistCountFromFirebase();
        setRealArtistCount(artistCount);
      } catch (error) {
        console.error('Error refreshing Firebase artist count:', error);
      }
    } catch (error) {
      console.error('Error refreshing Home data:', error);
    } finally {
      setRefreshing(false);
    }
  };

  // UI helper functions
  const getTimeOfDay = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'morning';
    if (hour < 17) return 'afternoon';
    return 'evening';
  };

  const getGreeting = () => {
    return `Good ${getTimeOfDay()}${user?.name ? `, ${user.name.split(' ')[0]}` : ''}!`;
  };

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.container}
      showsVerticalScrollIndicator={true}
      contentContainerStyle={{ flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#4C4EC7']} tintColor="#4C4EC7" />}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFF0" />
      <View style={{ flex: 1, paddingBottom: 20 }}>
        {/* Enhanced Header Section */}
        <View style={styles.enhancedHeader}>


          {/* Enhanced Search Bar */}
          <View style={styles.enhancedSearchContainer}>
            <View style={styles.searchInputContainer}>
              <Icon name="search" size={18} color="#9ca3af" style={styles.searchIcon} />
              <TextInput
                style={styles.enhancedSearchInput}
                placeholder="Search services..."
                placeholderTextColor="#9ca3af"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity
                  style={styles.clearButton}
                  onPress={() => setSearchQuery('')}
                >
                  <Icon name="x" size={16} color="#6b7280" />
                </TouchableOpacity>
              )}
            </View>
            {searchQuery.trim().length > 0 && (
              <View style={styles.homeSearchResults}>
                {matchingHomeServices.length > 0 ? matchingHomeServices.map(service => (
                  <TouchableOpacity
                    key={String(service.id)}
                    style={styles.homeSearchResult}
                    onPress={() => handleOpenHomeService(service.id, service.userId)}
                    activeOpacity={0.7}
                  >
                    <View style={styles.homeSearchResultText}>
                      <Text style={styles.homeSearchResultTitle} numberOfLines={1}>
                        {service.title || service.name || service.serviceTitle || 'Service'}
                      </Text>
                      <Text style={styles.homeSearchResultMeta} numberOfLines={1}>
                        {service.location || service.city || service.category || 'Service'}
                        {service.price ? ` · ${service.price}` : ''}
                      </Text>
                    </View>
                    <Icon name="chevron-right" size={18} color="#64748b" />
                  </TouchableOpacity>
                )) : (
                  <Text style={styles.homeSearchEmpty}>
                    {homeSearchLoading ? 'Loading services...' : 'No matching services found'}
                  </Text>
                )}
              </View>
            )}
          </View>
        </View>

          <View style={[styles.mainContent, searchQuery.trim() ? {
            marginTop: 106 + Math.max(1, matchingHomeServices.length) * 56 + 16,
          } : null]}>
          <View style={styles.enhancedNavigationSection}>
            {/* Quick Stats */}
            <View style={styles.quickStats} onLayout={handleFirstHomeContentLayout}>
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{eventCount}</Text>
              <Text style={styles.statLabel}>Events</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{artistCount}</Text>
              <Text style={styles.statLabel}>Artists</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{serviceCount}</Text>
              <Text style={styles.statLabel}>Services</Text>
            </View>
            </View>
              {/* Enhanced Navigation Grid */}
              <View style={styles.enhancedNavGrid}>
              {navigationItems.map((item, index) => {
                // For the 'tickets' card, show the image from the first real ticket if available
                if (item.id === 'tickets' && realTickets.length > 0 && realTickets[0].image) {
                return (
                  <Animated.View
                  key={item.id}
                  style={[
                    styles.navItem,
                    {
                    transform: [
                      { scale: animatedValues.cards[index].interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) },
                      { translateY: animatedValues.cards[index].interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }
                    ],
                    opacity: animatedValues.cards[index].interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
                    },
                  ]}
                  >
                  <TouchableOpacity
                    style={styles.navItemContent}
                    onPress={() => {
                    Animated.sequence([
                      Animated.timing(animatedValues.press, {
                      toValue: 0.95,
                      duration: 100,
                      useNativeDriver: true,
                      }),
                      Animated.spring(animatedValues.press, {
                      toValue: 1,
                      useNativeDriver: true,
                      damping: 8,
                      mass: 0.5,
                      }),
                    ]).start();
                    item.onPress();
                    }}
                    activeOpacity={0.8}
                  >
                    <View style={[styles.navItemGradient, { backgroundColor: item.colors[0] }]}>
                    <View style={styles.glassmorphismOverlay} />
                    {/* Show real ticket image */}
                    <View style={styles.navIconContainer}>
                      <Animated.Image
                      source={{ uri: realTickets[0].image }}
                      style={{ width: 48, height: 48, borderRadius: 12 }}
                      resizeMode="cover"
                      />
                    </View>
                    {item.badge && (
                      <Animated.View
                      style={[
                        styles.enhancedBadge,
                        { transform: [{ scale: animatedValues.pulse }] }
                      ]}
                      >
                      <Text style={styles.badgeText}>New</Text>
                      <View style={styles.badgePulse} />
                      </Animated.View>
                    )}
                    <View style={styles.particleContainer}>
                      <View style={[styles.particle, styles.particle1]} />
                      <View style={[styles.particle, styles.particle2]} />
                      <View style={[styles.particle, styles.particle3]} />
                    </View>
                    </View>
                    <View style={styles.navTextContainer}>
                    <Text style={styles.navItemLabel}>{item.title}</Text>
                    {item.subtitle && (
                      <Text style={styles.navItemSubtitle}>{item.subtitle}</Text>
                    )}
                    </View>
                  </TouchableOpacity>
                  </Animated.View>
                );
                }
                // Default nav item rendering
                return renderNavItem(item, index);
              })}
              </View>


          </View>
        </View>

      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFF0',
  },

  // Enhanced Header Styles
  enhancedHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 32,
    paddingBottom: 20,
    paddingHorizontal: 20,
    backgroundColor: '#FFFFF0',
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    zIndex: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 8,
  },
  headerContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  headerLeftSection: {
    flex: 1,
    position: 'relative',
  },
  enhancedHeaderWelcome: {
    fontSize: 15,
    color: '#64748b',
    marginBottom: 4,
    fontWeight: '500',
  },
  enhancedHeaderTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#042C57',
    letterSpacing: -0.5,
  },
  headerAccent: {
    width: 40,
    height: 4,
    backgroundColor: '#4C4EC7',
    borderRadius: 2,
    marginTop: 8,
  },
  headerRightSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  enhancedNotificationButton: {
    position: 'relative',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFF0',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4C4EC7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  notificationBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    backgroundColor: '#ef4444',
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
    borderWidth: 2,
    borderColor: '#ffffff',
  },
  notificationBadgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  enhancedAvatarContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFF0',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4C4EC7',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFF0',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Enhanced Search Styles
  enhancedSearchContainer: {
    width: '100%',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInputContainer: {
    width: '100%',
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFF0',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 0,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  searchIcon: {
    marginRight: 10,
  },
  enhancedSearchInput: {
    flex: 1,
    height: 40,
    paddingVertical: 0,
    includeFontPadding: false,
    fontSize: 15,
    lineHeight: 20,
    color: '#042C57',
    fontWeight: '500',
    textAlignVertical: 'center',
    backgroundColor: 'transparent',
    alignSelf: 'center',
  },
  clearButton: {
    padding: 4,
    backgroundColor: '#e2e8f0',
    borderRadius: 12,
  },
  homeSearchResults: {
    width: '100%',
    marginTop: 8,
    alignSelf: 'center',
    backgroundColor: '#FFFFF0',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 14,
    overflow: 'hidden',
    elevation: 3,
  },
  homeSearchResult: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  homeSearchResultText: {
    flex: 1,
    marginRight: 12,
  },
  homeSearchResultTitle: {
    color: '#042C57',
    fontSize: 14,
    fontWeight: '600',
  },
  homeSearchResultMeta: {
    marginTop: 3,
    color: '#64748b',
    fontSize: 12,
  },
  homeSearchEmpty: {
    paddingHorizontal: 14,
    paddingVertical: 16,
    color: '#64748b',
    fontSize: 14,
  },

  // Enhanced Main Content
  mainContent: {
    flex: 1,
    marginTop: 114,
  },
  enhancedNavigationSection: {
    flex: 1,
    backgroundColor: '#FFFFF0',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingTop: 24,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
  },

  // Quick Stats
  quickStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 20,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  statItem: {
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '800',
    color: '#4C4EC7',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 13,
    color: '#64748b',
    fontWeight: '600',
  },

  // Enhanced Navigation Grid
  enhancedNavGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    paddingTop: 24,
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  navItem: {
    width: '48%',
    aspectRatio: 1.2,
    marginBottom: 16,
  },
  navItemContent: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
  },
  navItemGradient: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 20,
    position: 'relative',
  },
  glassmorphismOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    backdropFilter: 'blur(10px)',
  },
  navIconContainer: {
    marginBottom: 8,
    zIndex: 2,
  },
  navTextContainer: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    right: 16,
    zIndex: 2,
  },
  navItemLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 2,
  },
  navItemSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
    fontWeight: '500',
  },

  // Enhanced Badge
  enhancedBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#ef4444',
    borderRadius: 12,
    paddingVertical: 4,
    paddingHorizontal: 8,
    zIndex: 3,
    shadowColor: '#ef4444',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  badgePulse: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
    backgroundColor: '#ef4444',
    borderRadius: 14,
    opacity: 0.3,
  },

  // Particle Effects
  particleContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  particle: {
    position: 'absolute',
    width: 6,
    height: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 3,
  },
  particle1: {
    top: '20%',
    left: '15%',
  },
  particle2: {
    top: '70%',
    right: '20%',
  },
  particle3: {
    bottom: '30%',
    left: '70%',
  },

  // Content Container
  contentContainer: {
    flex: 1,
    backgroundColor: '#FFFFF0',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  scrollView: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
  },

  // Enhanced Categories
  enhancedCategoriesSection: {
    marginBottom: 24,
  },
  enhancedSectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#042C57',
    marginBottom: 16,
    letterSpacing: -0.3,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
    marginTop: 2,
  },
  categoriesScroll: {
    flexDirection: 'row',
  },
  enhancedCategoryButton: {
    backgroundColor: 'rgba(79, 70, 229, 0.08)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    marginRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(79, 70, 229, 0.1)',
  },
  enhancedCategoryButtonActive: {
    backgroundColor: '#4C4EC7',
    borderColor: '#4C4EC7',
    shadowColor: '#4C4EC7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  categoryIconContainer: {
    marginRight: 8,
  },
  enhancedCategoryButtonText: {
    color: '#4C4EC7',
    fontSize: 14,
    fontWeight: '600',
  },
  enhancedCategoryButtonTextActive: {
    color: '#ffffff',
  },

  // Enhanced Section Headers
  enhancedSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  seeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(79, 70, 229, 0.08)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    gap: 4,
  },
  seeAllText: {
    color: '#4C4EC7',
    fontSize: 14,
    fontWeight: '600',
  },

  // Enhanced Trending Section
  enhancedTrendingSection: {
    marginBottom: 48,
  },
  trendingScroll: {
    paddingBottom: 8,
  },
  enhancedTrendingCard: {
    width: 180,
    borderRadius: 20,
    backgroundColor: '#FFFFF0',
    marginRight: 16,
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    overflow: 'hidden',
  },
  trendingImageContainer: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  trendingCardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  enhancedTrendingContent: {
    padding: 16,
  },
  enhancedTrendingTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#042C57',
    marginBottom: 8,
    lineHeight: 20,
  },
  trendingInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  trendingInfoText: {
    fontSize: 13,
    color: '#64748b',
    marginLeft: 6,
    fontWeight: '500',
  },
  enhancedTrendingPrice: {
    backgroundColor: 'rgba(79, 70, 229, 0.1)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  trendingPriceText: {
    color: '#4C4EC7',
    fontSize: 14,
    fontWeight: '700',
  },

  // Enhanced Events Section
  enhancedEventsSection: {
    marginBottom: 100,
  },

  // Enhanced Event Cards
  enhancedEventCard: {
    backgroundColor: '#FFFFF0',
    borderRadius: 24,
    marginBottom: 20,
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 6,
    overflow: 'hidden',
  },
  eventCardHeader: {
    position: 'relative',
  },
  eventImageContainer: {
    height: 140,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  eventCardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
  },
  eventIcon: {
    opacity: 0.9,
    zIndex: 2,
  },
  eventDateBadge: {
    position: 'absolute',
    top: 16,
    right: 16,
    backgroundColor: '#FFFFF0',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  eventDateText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#4C4EC7',
    lineHeight: 16,
  },
  eventMonthText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748b',
    marginTop: 2,
  },
  enhancedEventContent: {
    padding: 20,
  },
  eventTitleSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  enhancedEventTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#042C57',
    flex: 1,
    marginRight: 12,
    lineHeight: 26,
  },
  eventCategoryBadge: {
    backgroundColor: 'rgba(79, 70, 229, 0.1)',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  eventCategoryText: {
    fontSize: 12,
    color: '#4C4EC7',
    fontWeight: '600',
  },
  enhancedEventDescription: {
    fontSize: 15,
    color: '#64748b',
    lineHeight: 22,
    marginBottom: 16,
    fontWeight: '500',
  },
  enhancedEventFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
  },
  eventLocationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  locationIconContainer: {
    width: 24,
    height: 24,
    backgroundColor: '#FFFFF0',
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  eventLocationText: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
  },
  eventPriceContainer: {
    alignItems: 'flex-end',
  },
  eventPriceLabel: {
    fontSize: 12,
    color: '#94a3b8',
    fontWeight: '500',
  },
  enhancedEventPrice: {
    fontSize: 18,
    fontWeight: '800',
    color: '#4C4EC7',
  },
  enhancedBuyButton: {
    backgroundColor: '#4C4EC7',
    borderRadius: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4C4EC7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  buyButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
    marginRight: 8,
  },
  buyButtonIcon: {
    opacity: 0.9,
  },

  // Enhanced Service Cards
  enhancedServiceCard: {
    backgroundColor: '#FFFFF0',
    borderRadius: 20,
    marginBottom: 16,
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    overflow: 'hidden',
  },
  serviceCardHeader: {
    position: 'relative',
  },
  serviceImageContainer: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  serviceCardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  servicePriceBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#FFFFF0',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  servicePriceText: {
    color: '#4C4EC7',
    fontSize: 16,
    fontWeight: '800',
  },
  serviceAvailabilityBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#FFFFF0',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  availabilityDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  availabilityText: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '600',
  },
  enhancedServiceDetails: {
    padding: 16,
  },
  enhancedServiceTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#042C57',
    marginBottom: 12,
  },
  serviceMetrics: {
    gap: 8,
  },
  serviceMetric: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  serviceMetricText: {
    fontSize: 14,
    color: '#64748b',
    marginLeft: 8,
    fontWeight: '500',
  },

  // Enhanced Artist Cards
  enhancedArtistCard: {
    backgroundColor: '#FFFFF0',
    borderRadius: 20,
    marginBottom: 16,
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
    overflow: 'hidden',
  },
  artistCardHeader: {
    position: 'relative',
  },
  artistImageContainer: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  artistCardOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.1)',
  },
  artistRatingBadge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: '#FFFFF0',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  artistRatingText: {
    fontSize: 14,
    color: '#042C57',
    marginLeft: 4,
    fontWeight: '700',
  },
  enhancedArtistContent: {
    padding: 16,
  },
  artistTitleSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  enhancedArtistName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#042C57',
    flex: 1,
    marginRight: 12,
  },
  artistSpecialtyBadge: {
    backgroundColor: 'rgba(79, 70, 229, 0.1)',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  artistSpecialtyText: {
    fontSize: 12,
    color: '#4C4EC7',
    fontWeight: '600',
  },
  enhancedArtistDescription: {
    fontSize: 14,
    color: '#64748b',
    lineHeight: 20,
    marginBottom: 16,
    fontWeight: '500',
  },
  enhancedContactButton: {
    backgroundColor: '#4C4EC7',
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4C4EC7',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  contactButtonIcon: {
    marginRight: 8,
  },
  contactButtonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '600',
  },

});