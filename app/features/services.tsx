import { FEATURES_HOME_HREF, FeaturePageLayout, featureStyles } from '@/src/components/client/features/FeaturePageLayout';
import { Theme } from '@/src/constants/theme';
import {
  Camera,
  Coffee,
  Home,
  Music,
  Users,
  Utensils,
} from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

const services = [
  {
    title: 'Catering Services',
    icon: Utensils,
    description: 'Professional catering for all types of events',
    features: ['Custom menus', 'Professional staff', 'Equipment included', 'Dietary accommodations'],
  },
  {
    title: 'Venue Booking',
    icon: Home,
    description: 'Find and book the perfect venue for your event',
    features: ['Wide selection', 'Virtual tours', 'Instant booking', 'Flexible packages'],
  },
  {
    title: 'Entertainment',
    icon: Music,
    description: 'Live music, DJs, and entertainment services',
    features: ['Live bands', 'Professional DJs', 'Sound systems', 'Lighting setup'],
  },
  {
    title: 'Photography',
    icon: Camera,
    description: 'Capture your special moments professionally',
    features: ['Event photography', 'Video recording', 'Drone shots', 'Quick delivery'],
  },
  {
    title: 'Event Planning',
    icon: Users,
    description: 'Complete event planning and coordination',
    features: ['Full planning', 'Day coordination', 'Vendor management', 'Timeline creation'],
  },
  {
    title: 'Specialty Services',
    icon: Coffee,
    description: 'Additional services to enhance your event',
    features: ['Decorations', 'Transportation', 'Security', 'Special effects'],
  },
];

export default function Services() {
  return (
    <FeaturePageLayout
      title="Services"
      eyebrow="Plan with confidence"
      heading="Event services"
      description="Explore the professional services that help make every event memorable."
      backHref={FEATURES_HOME_HREF}
    >
      {services.map(({ title, icon: ServiceIcon, description, features: serviceFeatures }) => (
        <View key={title} style={featureStyles.card}>
          <View style={styles.serviceHeader}>
            <View style={styles.serviceIcon}>
              <ServiceIcon size={21} color={Theme.colors.primary} />
            </View>
            <Text style={[featureStyles.sectionTitle, styles.serviceTitle]}>{title}</Text>
          </View>
          <Text style={[featureStyles.body, styles.description]}>{description}</Text>
          <View style={styles.featureList}>
            {serviceFeatures.map((feature) => (
              <View key={feature} style={styles.featureRow}>
                <View style={styles.bullet} />
                <Text style={styles.featureText}>{feature}</Text>
              </View>
            ))}
          </View>
        </View>
      ))}
    </FeaturePageLayout>
  );
}

const styles = StyleSheet.create({
  serviceHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: 12,
  },
  serviceIcon: {
    alignItems: 'center',
    backgroundColor: '#EEEEFF',
    borderRadius: 13,
    height: 44,
    justifyContent: 'center',
    marginRight: 12,
    width: 44,
  },
  serviceTitle: {
    flex: 1,
    marginBottom: 0,
  },
  description: {
    marginBottom: 14,
  },
  featureList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    rowGap: 10,
  },
  featureRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginRight: 14,
    minWidth: '42%',
  },
  bullet: {
    backgroundColor: Theme.colors.primary,
    borderRadius: 3,
    height: 6,
    marginRight: 8,
    width: 6,
  },
  featureText: {
    color: Theme.colors.textLight,
    fontFamily: Theme.typography.fontFamily.regular,
    fontSize: 12,
  },
});
