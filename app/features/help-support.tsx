import { FEATURES_HOME_HREF, FeaturePageLayout, featureStyles } from '@/src/components/client/features/FeaturePageLayout';
import { Theme } from '@/src/constants/theme';
import * as Linking from 'expo-linking';
import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

const contacts = [
  {
    title: 'WhatsApp Support',
    description: 'Get instant help via WhatsApp',
    value: '+212 701-186390',
    icon: 'message-circle',
    url: `https://wa.me/212701186390?text=${encodeURIComponent('Hello, I need help with InEvent app.')}`,
  },
  {
    title: 'Phone Support',
    description: 'Speak directly with our team',
    value: '+212 701-186390',
    icon: 'phone',
    url: 'tel:+212701186390',
  },
  {
    title: 'Email Support',
    description: 'Send us your questions',
    value: 'support@inevent.ma',
    icon: 'mail',
    url: 'mailto:support@inevent.ma',
  },
];

const faqData = [
  {
    question: 'How do I book an event?',
    answer: 'Browse our events, select your preferred event, choose your tickets, and complete the secure checkout process. You\'ll receive a confirmation email with your tickets.',
  },
  {
    question: 'Can I cancel or refund my booking?',
    answer: 'Cancellation policies vary by event. Check the specific event\'s cancellation policy before booking. Most events allow cancellation up to 24-48 hours before the event date.',
  },
  {
    question: 'How do I become a service provider?',
    answer: 'Click on "Become a Provider" in the app, complete the registration form, upload your credentials, and our team will review your application within 2-3 business days.',
  },
  {
    question: 'Is my payment information secure?',
    answer: 'Yes, we use industry-standard encryption and secure payment processors. We never store your full credit card information on our servers.',
  },
  {
    question: 'What if an event is cancelled?',
    answer: 'If an event is cancelled by the organizer, you\'ll receive a full refund automatically within 3-5 business days. You\'ll also be notified immediately via email and push notification.',
  },
];

export default function HelpSupport() {
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);

  return (
    <FeaturePageLayout
      title="Help & Support"
      eyebrow="We're here to help"
      heading="How can we help?"
      description="Get in touch with our team or browse answers to common questions."
      backHref={FEATURES_HOME_HREF}
    >
      <Text style={styles.sectionHeading}>Contact support</Text>
      {contacts.map((contact) => (
        <TouchableOpacity
          key={contact.title}
          accessibilityRole="button"
          accessibilityLabel={`${contact.title}: ${contact.value}`}
          activeOpacity={0.78}
          onPress={() => Linking.openURL(contact.url)}
          style={featureStyles.card}
        >
          <View style={styles.contactRow}>
            <View style={styles.contactIcon}>
              <Icon name={contact.icon} size={20} color={Theme.colors.primary} />
            </View>
            <View style={styles.contactInfo}>
              <Text style={styles.contactTitle}>{contact.title}</Text>
              <Text style={styles.contactDescription}>{contact.description}</Text>
              <Text style={styles.contactValue}>{contact.value}</Text>
            </View>
            <Icon name="external-link" size={17} color={Theme.colors.textLight} />
          </View>
        </TouchableOpacity>
      ))}

      <Text style={[styles.sectionHeading, styles.faqHeading]}>Frequently asked questions</Text>
      {faqData.map((faq, index) => {
        const expanded = expandedFaq === index;
        return (
          <View key={faq.question} style={featureStyles.card}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={() => setExpandedFaq(expanded ? null : index)}
              style={styles.faqButton}
            >
              <Text style={styles.faqQuestion}>{faq.question}</Text>
              <Icon
                name={expanded ? 'minus' : 'plus'}
                size={19}
                color={Theme.colors.primary}
              />
            </TouchableOpacity>
            {expanded && <Text style={featureStyles.body}>{faq.answer}</Text>}
          </View>
        );
      })}
    </FeaturePageLayout>
  );
}

const styles = StyleSheet.create({
  sectionHeading: {
    color: Theme.colors.textDark,
    fontFamily: Theme.typography.fontFamily.bold,
    fontSize: 18,
    marginBottom: 12,
  },
  contactRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  contactIcon: {
    alignItems: 'center',
    backgroundColor: '#EEEEFF',
    borderRadius: 13,
    height: 44,
    justifyContent: 'center',
    marginRight: 13,
    width: 44,
  },
  contactInfo: {
    flex: 1,
  },
  contactTitle: {
    color: Theme.colors.textDark,
    fontFamily: Theme.typography.fontFamily.semiBold,
    fontSize: 14,
    marginBottom: 3,
  },
  contactDescription: {
    color: Theme.colors.textLight,
    fontFamily: Theme.typography.fontFamily.regular,
    fontSize: 12,
    marginBottom: 4,
  },
  contactValue: {
    color: Theme.colors.primary,
    fontFamily: Theme.typography.fontFamily.medium,
    fontSize: 12,
  },
  faqHeading: {
    marginTop: 14,
  },
  faqButton: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  faqQuestion: {
    color: Theme.colors.textDark,
    flex: 1,
    fontFamily: Theme.typography.fontFamily.semiBold,
    fontSize: 14,
    lineHeight: 21,
    marginRight: 12,
  },
});
