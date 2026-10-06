import { useApp } from '@/src/context/AppContext';
import { useAuth } from '@/src/context/AuthContext';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    Animated,
    Dimensions,
    FlatList,
    Modal,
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
import { fetchArtists, fetchServices, fetchTickets } from '../../src/api';
import { fetchArtistsFromFirebase } from '../../src/firebase/artistsService';
import { fetchAllTickets } from '../../src/firebase/clientTicketsService';
import { fetchMarketplaceServiceCountFromFirebase } from '../../src/firebase/fetchAllServices';
import { searchMarketplace } from '../../src/firebase/marketplaceSearchService';
import { useMarketplaceStore } from '../../stores/useMarketplaceStore';
import { dummyTickets } from './tickets';

const { width, height } = Dimensions.get('window');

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

interface FeaturedService {
  id: number;
  title: string;
  icon: string;
}



export default function EventApp() {
  const scrollViewRef = useRef<ScrollView>(null);
  const { user } = useAuth();
  const router = useRouter();
  const [isPopupVisible, setPopupVisible] = useState(false);
  const [popupContent, setPopupContent] = useState<'features' | 'services' | 'artists' | 'tickets'>('features');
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

  const [realArtists, setRealArtists] = useState<Artist[]>([]);
  const [realTickets, setRealTickets] = useState<any[]>([]);
  const [eventCount, setEventCount] = useState<number>(dummyTickets.length);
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

  // Define functions first before using them in useMemo
  const handleShowPopup = (content: 'features' | 'services' | 'artists' | 'tickets') => {
    setPopupContent(content);
    setPopupVisible(true);
  };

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
  const navigationItems = useMemo(() => [
    {
      id: 'features',
      title: 'Features',
      subtitle: 'Explore all',
      icon: 'grid',
      colors: ['#4c4ec7', '#4c4ec7'] as [string, string],
      onPress: () => handleShowPopup('features'),
      badge: true,
    },
    {
      id: 'events',
      title: 'Marketplace',
      subtitle: 'Discover amazing',
      icon: 'calendar',
      colors: ['#4c4ec7', '#4c4ec7'] as [string, string],
      onPress: () => router.push('/(client)/search'),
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
      onPress: () => router.push('/(client)/tickets'),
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
    const gradientIndex = index % 6;
    return (
      <TouchableOpacity
        key={service.id}
        style={styles.enhancedServiceCard}
        onPress={() => handleOpenHomeService(service.id, service.userId || service.artistId)}
        activeOpacity={0.95}
      >
        <View style={styles.serviceCardHeader}>
          <View style={[styles.serviceImageContainer, { backgroundColor: ['#667eea','#f093fb','#4facfe','#43e97b','#fa709a','#a8edea'][gradientIndex] }]}> 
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
              backgroundColor: service.available === 'Available' ? '#10b981' : '#f59e0b'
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
    const gradientIndex = index % 6;
    const COLORS = ['#667eea','#f093fb','#4facfe','#43e97b','#fa709a','#a8edea'];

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
          <View style={[styles.artistImageContainer, { backgroundColor: ['#667eea','#f093fb','#4facfe','#43e97b','#fa709a','#a8edea'][gradientIndex] }]}>
            <Icon name="user" size={24} color="#ffffff" />
            <View style={styles.artistCardOverlay} />
          </View>
          <View style={styles.artistRatingBadge}>
            <Icon name="star" size={12} color="#f59e0b" />
            <Text style={styles.artistRatingText}>{artist.rating}</Text>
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
    const gradientIndex = index % 6;
    const COLORS = ['#667eea','#f093fb','#4facfe','#43e97b','#fa709a','#a8edea'];

    return (
      <TouchableOpacity
        key={ticket.id}
        style={styles.enhancedTrendingCard}
        onPress={() => router.push({ pathname: '/(client)/(hidden)/ticket/[ticket]', params: { ticket: ticket.id.toString() } })}
        activeOpacity={0.95}
      >
        <View style={[
          styles.trendingImageContainer,
          { backgroundColor: ['#667eea','#f093fb','#4facfe','#43e97b','#fa709a','#a8edea'][index % 6] }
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

  // Fetch real artists and tickets when popup opens
  useEffect(() => {
    if (isPopupVisible && popupContent === 'artists') {
      fetchArtistsFromFirebase()
        .then((firebaseArtists) => {
          // Ensure all required fields exist for Artist type
          const mapped = firebaseArtists.map((a: any, i: number) => ({
            id: a.id ?? i,
            name: a.name ?? '',
            description: a.description ?? '',
            specialty: a.specialty ?? '',
            rating: a.rating ?? 0,
            image: a.image ?? '',
          }));
          setRealArtists(mapped);
        })
        .catch(() => fetchArtists().then((fallbackArtists) => {
          const mapped = fallbackArtists.map((a: any, i: number) => ({
            id: a.id ?? i,
            name: a.name ?? '',
            description: a.description ?? '',
            specialty: a.specialty ?? '',
            rating: a.rating ?? 0,
            image: a.image ?? '',
          }));
          setRealArtists(mapped);
        }));
    }
    if (isPopupVisible && popupContent === 'tickets') {
      fetchTickets().then(setRealTickets);
    }
  }, [isPopupVisible, popupContent]);

  // Load counts from real Firebase data once on mount
  useEffect(() => {
    fetchAllTickets()
      .then((tickets) => {
        setRealTickets(tickets);
        setEventCount(tickets.length);
      })
      .catch((error) => {
        console.error('Error fetching all tickets for event count:', error);
        setEventCount(dummyTickets.length);
      });

    fetchArtistsFromFirebase()
      .then((firebaseArtists) => {
        const mapped = firebaseArtists.map((a: any, i: number) => ({
          id: a.id ?? i,
          name: a.name ?? '',
          description: a.description ?? '',
          specialty: a.specialty ?? '',
          rating: a.rating ?? 0,
          image: a.image ?? '',
        }));
        setRealArtists(mapped);
        setArtistCount(mapped.length || savedArtists.length || artists.length);
      })
      .catch(() => fetchArtists().then((fallbackArtists) => {
        const mapped = fallbackArtists.map((a: any, i: number) => ({
          id: a.id ?? i,
          name: a.name ?? '',
          description: a.description ?? '',
          specialty: a.specialty ?? '',
          rating: a.rating ?? 0,
          image: a.image ?? '',
        }));
        setRealArtists(mapped);
        setArtistCount(mapped.length || savedArtists.length || artists.length);
      }));
  }, []);

  useEffect(() => {
    fetchMarketplaceServiceCountFromFirebase()
      .then(setServiceCount)
      .catch((error) => {
        console.error('Error fetching Firebase marketplace service count:', error);
      });
  }, [setServiceCount]);

  useEffect(() => {
    const savedCount = getSavedArtists().length;
    setArtistCount(savedCount > 0 ? savedCount : (realArtists.length || artists.length));
  }, [savedArtists, realArtists.length, getSavedArtists, artists.length]);

  // Fetch top tickets for Trending Now
  useEffect(() => {
    fetchAllTickets().then((tickets) => {
      // Sort by availableTickets (if exists), fallback to createdAt or id
      const sorted = [...tickets].sort((a: any, b: any) => {
        if (typeof b.availableTickets === 'number' && typeof a.availableTickets === 'number') {
          return b.availableTickets - a.availableTickets;
        }
        if (b.createdAt && a.createdAt) {
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        }
        return (Number(b.id) || 0) - (Number(a.id) || 0);
      });
      setTopTickets(sorted.slice(0, 8));
    });
  }, []);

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

  // 2. Fetch real services from the marketplace API
  useEffect(() => {
    fetchServices()
      .then(services => {
        if (Array.isArray(services)) {
          // Shuffle services for randomness
          const shuffled = services.sort(() => 0.5 - Math.random());
          setRealServices(shuffled);
        } else {
          console.error('Services is not an array:', services);
          setRealServices([]);
        }
      })
      .catch(error => {
        console.error('Error fetching services:', error);
        setRealServices([]);
      });
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    fetchMarketplaceServiceCountFromFirebase()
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
      const firebaseArtists = await fetchArtistsFromFirebase();
      const mapped = firebaseArtists.map((a: any, i: number) => ({
        id: a.id ?? i, name: a.name ?? '', description: a.description ?? '',
        specialty: a.specialty ?? '', rating: a.rating ?? 0, image: a.image ?? '',
      }));
      setRealArtists(mapped);
      setArtistCount(mapped.length);
    } catch { /* ignore refresh errors */ }
    setRefreshing(false);
  };

  const handleFeatureNavigation = (featureTitle: string) => {
    setPopupVisible(false); // Close the popup first
    
    switch (featureTitle) {
      case 'Become Provider':
        Alert.alert('Coming Soon', 'The provider program will be available soon.');
        break;
      case 'Services':
        router.push('/(client)/(hidden)/features/services');
        break;
      case 'Help & Support':
        router.push('/(client)/(hidden)/features/help-support');
        break;
      case 'About Us':
        router.push('/(client)/(hidden)/features/about-us');
        break;
      default:
        break;
    }
  };

  // Enhanced popup content renderer
  const renderPopupContent = () => {
    switch (popupContent) {
      case 'features':
        return (
          <View style={styles.enhancedPopupContent}>
            <View style={styles.popupTitleContainer}>
              <Text style={styles.enhancedPopupTitle}>Discover Features</Text>
              <Text style={styles.popupSubtitle}>Everything you need for perfect events</Text>
            </View>
            <View style={styles.enhancedFeaturesGrid}>
              {featuredServices.map((item, index) => (
                <TouchableOpacity 
                  key={item.id} 
                  style={styles.enhancedFeatureItem}
                  onPress={() => handleFeatureNavigation(item.title)}
                >
                  <View style={[styles.enhancedFeatureIcon, {
                    backgroundColor: ['#667eea','#f093fb','#4facfe','#43e97b','#fa709a','#a8edea'][index % 6],
                  }]}>
                    <Icon name={item.icon} size={24} color="#fff" />
                  </View>
                  <Text style={styles.enhancedFeatureTitle}>{item.title}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        );
      case 'services':
        return (
          <View style={styles.enhancedPopupContent}>
            <View style={styles.popupTitleContainer}>
              <Text style={styles.enhancedPopupTitle}>Premium Services</Text>
              <Text style={styles.popupSubtitle}>Professional services for your events</Text>
            </View>
            <FlatList
              data={realServices}
              renderItem={({ item, index }) => renderServiceCard(item, index)}
              keyExtractor={item => item.id.toString()}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.enhancedPopupList}
            />
          </View>
        );
      case 'tickets':
        return (
          <View style={styles.enhancedPopupContent}>
            <View style={styles.popupTitleContainer}>
              <Text style={styles.enhancedPopupTitle}>Event Tickets</Text>
              <Text style={styles.popupSubtitle}>Book your spot at amazing events</Text>
            </View>
            <FlatList
              data={realTickets}
              renderItem={({ item, index }) => renderTicketCard(item, index)}
              keyExtractor={item => item.id.toString()}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.enhancedPopupList}
            />
          </View>
        );
      case 'artists':
        return (
          <View style={styles.enhancedPopupContent}>
            <View style={styles.popupTitleContainer}>
              <Text style={styles.enhancedPopupTitle}>Featured Artists</Text>
              <Text style={styles.popupSubtitle}>Connect with talented professionals</Text>
            </View>
            <FlatList
              data={realArtists}
              renderItem={({ item, index }) => renderArtistCard(item, index)}
              keyExtractor={item => item.id.toString()}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.enhancedPopupList}
            />
          </View>
        );
      default:
        return null;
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

  const featuredServices: FeaturedService[] = [

    { id: 7, title: 'Become Provider', icon: 'user' },
    { id: 8, title: 'Services', icon: 'grid' },
    { id: 10, title: 'Help & Support', icon: 'help-circle' },
    { id: 11, title: 'About Us', icon: 'heart' }
  ];

  return (
    <ScrollView
      ref={scrollViewRef}
      style={styles.container}
      showsVerticalScrollIndicator={true}
      contentContainerStyle={{ flexGrow: 1 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#4f46e5']} tintColor="#4f46e5" />}
    >
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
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
            <View style={styles.quickStats}>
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

        {/* Enhanced Popup Modal */}
        <Modal
          animationType="slide"
          transparent={true}
          visible={isPopupVisible}
          onRequestClose={() => setPopupVisible(false)}
        >
          <View style={styles.enhancedModalOverlay}>
            <View style={styles.enhancedModalContent}>
              <View style={styles.enhancedModalHeader}>
                <View style={styles.modalHandleBar} />
                <TouchableOpacity
                  style={styles.enhancedModalCloseButton}
                  onPress={() => setPopupVisible(false)}
                >
                  <Icon name="x" size={24} color="#6b7280" />
                </TouchableOpacity>
              </View>
              {renderPopupContent()}
            </View>
          </View>
        </Modal>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fafc',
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
    backgroundColor: '#ffffff',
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
    color: '#0f172a',
    letterSpacing: -0.5,
  },
  headerAccent: {
    width: 40,
    height: 4,
    backgroundColor: '#4f46e5',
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
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4f46e5',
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
    backgroundColor: '#e0e7ff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#e0e7ff',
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
    backgroundColor: '#f8fafc',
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
    color: '#0f172a',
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
    backgroundColor: '#ffffff',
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
    color: '#0f172a',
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
    backgroundColor: '#ffffff',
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
    color: '#4f46e5',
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
    backgroundColor: '#f8fafc',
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
    color: '#0f172a',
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
    backgroundColor: '#4f46e5',
    borderColor: '#4f46e5',
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  categoryIconContainer: {
    marginRight: 8,
  },
  enhancedCategoryButtonText: {
    color: '#4f46e5',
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
    color: '#4f46e5',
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
    backgroundColor: '#ffffff',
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
    color: '#0f172a',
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
    color: '#4f46e5',
    fontSize: 14,
    fontWeight: '700',
  },

  // Enhanced Events Section
  enhancedEventsSection: {
    marginBottom: 100,
  },

  // Enhanced Event Cards
  enhancedEventCard: {
    backgroundColor: '#ffffff',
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
    backgroundColor: '#ffffff',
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
    color: '#4f46e5',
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
    color: '#0f172a',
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
    color: '#4f46e5',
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
    backgroundColor: '#f8fafc',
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
    color: '#4f46e5',
  },
  enhancedBuyButton: {
    backgroundColor: '#4f46e5',
    borderRadius: 16,
    paddingVertical: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4f46e5',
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
    backgroundColor: '#ffffff',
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
    backgroundColor: '#ffffff',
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
    color: '#4f46e5',
    fontSize: 16,
    fontWeight: '800',
  },
  serviceAvailabilityBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: '#ffffff',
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
    color: '#0f172a',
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
    backgroundColor: '#ffffff',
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
    backgroundColor: '#ffffff',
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
    color: '#0f172a',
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
    color: '#0f172a',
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
    color: '#4f46e5',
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
    backgroundColor: '#4f46e5',
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#4f46e5',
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

  // Enhanced Modal Styles
  enhancedModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  enhancedModalContent: {
    backgroundColor: '#f8fafc',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 20,
    paddingBottom: 40,
    maxHeight: height * 0.85,
  },
  enhancedModalHeader: {
    alignItems: 'center',
    paddingVertical: 16,
    position: 'relative',
  },
  modalHandleBar: {
    width: 48,
   
    borderRadius: 20,
    shadowColor: '#64748b',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  enhancedModalCloseButton: {
    position: 'absolute',
    right: 0,
    top: 0,
    padding: 8,
    zIndex: 2,
  },

  // Enhanced Popup Content
  enhancedPopupContent: {
    padding: 16,
    backgroundColor: 'transparent',
  },
  popupTitleContainer: {
    marginBottom: 16,
    alignItems: 'center',
  },
  enhancedPopupTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#0f172a',
    marginBottom: 4,
    textAlign: 'center',
  },
  popupSubtitle: {
    fontSize: 14,
    color: '#64748b',
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 12,
  },
  enhancedPopupList: {
    paddingBottom: 40,
  },

  // Enhanced Features Grid
  enhancedFeaturesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingBottom: 20,
  },
  enhancedFeatureItem: {
    width: '48%',
    alignItems: 'center',
    marginBottom: 24,
  },
  enhancedFeatureIcon: {
    width: 64,
    height: 64,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
          shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  // Add enhancedFeatureTitle style (fix typo, was enhancedFeatureText before)
  enhancedFeatureTitle: {
    fontSize: 14,
    color: '#0f172a',
    fontWeight: '600',
    textAlign: 'center',
  },

});