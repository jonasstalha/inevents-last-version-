import { privacyPolicySections, termsOfServiceSections } from "@/src/constants/legal";
import { useAuth, UserProfileMissingError } from "@/src/context/AuthContext";
import { auth, db } from "@/src/firebase/firebaseConfig";
import { getAuthErrorMessage, getPasswordResetErrorMessage } from "@/src/utils/authErrors";
import { FontAwesome5, Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Google from "expo-auth-session/providers/google";
import { useRouter } from "expo-router";
import { GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { useEffect, useState } from "react";
import {
    ActivityIndicator,
    Alert,
    Dimensions,
    Keyboard,
    Modal,
    Platform,
    ScrollView,
    StatusBar,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";

const { width, height } = Dimensions.get("window");
const AUTH_PENDING_REDIRECT_KEY = "@auth_pending_redirect";

// Modern Input Component
const ModernInput = ({
  label,
  value,
  onChangeText,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "sentences",
  error = "",
  placeholder = "",
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: any;
  autoCapitalize?: any;
  error?: string;
  placeholder?: string;
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [isPasswordHidden, setIsPasswordHidden] = useState(secureTextEntry);
  const shouldShowPasswordToggle = secureTextEntry;

  return (
    <View style={styles.inputContainer}>
      <View style={styles.inputWrapper}>
        <TextInput
          style={[
            styles.input,
            shouldShowPasswordToggle && styles.inputWithAction,
            isFocused && styles.inputFocused,
            error ? styles.inputError : null,
          ]}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={
            shouldShowPasswordToggle ? isPasswordHidden : secureTextEntry
          }
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          placeholder={placeholder || label}
          placeholderTextColor="#B0B8C1"
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
        />
        {shouldShowPasswordToggle ? (
          <TouchableOpacity
            style={styles.inputAction}
            onPress={() => setIsPasswordHidden((current) => !current)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={
              isPasswordHidden ? "Show password" : "Hide password"
            }
          >
            <Ionicons
              name={isPasswordHidden ? "eye-off-outline" : "eye-outline"}
              size={20}
              color="#6B7280"
            />
          </TouchableOpacity>
        ) : null}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
};

// Modern Button Component
const ModernButton = ({
  title,
  onPress,
  loading = false,
  variant = "primary",
  style = {},
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: "primary" | "secondary" | "outline";
  style?: any;
}) => {
  const buttonStyles = [
    styles.button,
    variant === "primary" && styles.buttonPrimary,
    variant === "secondary" && styles.buttonSecondary,
    variant === "outline" && styles.buttonOutline,
    style,
  ];

  const textStyles = [
    styles.buttonText,
    variant === "outline" && styles.buttonTextOutline,
  ];

  return (
    <TouchableOpacity
      style={buttonStyles}
      onPress={onPress}
      disabled={loading}
      activeOpacity={0.85}
    >
      {loading ? (
        <ActivityIndicator color={variant === "outline" ? "#4C4EC7" : "#fff"} />
      ) : (
        <Text style={textStyles}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};

// Role Selection Card
const RoleCard = ({
  role,
  title,
  description,
  icon,
  active,
  onPress,
}: {
  role: string;
  title: string;
  description: string;
  icon: string;
  active: boolean;
  onPress: () => void;
}) => {
  return (
    <TouchableOpacity
      style={[styles.roleCard, active && styles.roleCardActive]}
      onPress={onPress}
      activeOpacity={0.7}
    >
      <View style={styles.roleIconContainer}>
        <FontAwesome5
          name={icon}
          size={26}
          color={active ? "#4C4EC7" : "#6B7280"}
        />
      </View>
      <View style={styles.roleContent}>
        <Text style={[styles.roleTitle, active && styles.roleTitleActive]}>
          {title}
        </Text>
        <Text style={styles.roleDescription}>{description}</Text>
      </View>
      {active && (
        <View style={styles.roleCheckmark}>
          <FontAwesome5 name="check" size={14} color="#fff" />
        </View>
      )}
    </TouchableOpacity>
  );
};

// Category Tag Component (deprecated - now using inline chips)

export default function AuthScreen() {
  const { login, register, completeProfile, logout, profileStatus, resetPassword } = useAuth();
  const router = useRouter();

  const navigateAfterAuth = async (fallbackRoute: string) => {
    const allowedRouteGroup = fallbackRoute.startsWith("/(artist)")
      ? "/(artist)"
      : fallbackRoute.startsWith("/(client)")
        ? "/(client)"
        : null;

    try {
      const storedRedirect = await AsyncStorage.getItem(
        AUTH_PENDING_REDIRECT_KEY,
      );
      if (storedRedirect) {
        await AsyncStorage.removeItem(AUTH_PENDING_REDIRECT_KEY);
        const parsedRedirect = JSON.parse(storedRedirect) as {
          pathname?: string;
          params?: Record<string, string>;
        };

        const pathname = parsedRedirect?.pathname;
        if (
          pathname &&
          allowedRouteGroup &&
          (pathname === allowedRouteGroup ||
            pathname.startsWith(`${allowedRouteGroup}/`))
        ) {
          if (parsedRedirect.params && Object.keys(parsedRedirect.params).length > 0) {
            router.replace(pathname as any, parsedRedirect.params as any);
          } else {
            router.replace(pathname as any);
          }
          return;
        }
      }
    } catch (redirectError) {
      console.warn("Failed to restore pending auth redirect:", redirectError);
    }

    router.replace(fallbackRoute as any);
  };

  // Form states
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [city, setCity] = useState("");
  const [userRole, setUserRole] = useState<"client" | "artist">("client");
  const [loading, setLoading] = useState(false);
  const [recoveryRoleSelected, setRecoveryRoleSelected] = useState(false);

  // Google Sign-In states
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showRoleSelection, setShowRoleSelection] = useState(false);
  const [googleUserData, setGoogleUserData] = useState<any>(null);
  const [showGoogleArtistForm, setShowGoogleArtistForm] = useState(false);

  // Google Sign-In hook - CORRECTED for Native Android
  // NOTE: androidClientId MUST match the OAuth 2.0 credential registered in Firebase Console
  // for package: com.jonass7896.InEvent with SHA-1: 5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25
  const [request, response, promptAsync] = Google.useAuthRequest({
    iosClientId:
      "780609459655-33kqf1801palf7v922atpse13ictumgr.apps.googleusercontent.com",
    androidClientId:
      "780609459655-ve5ukpp1ojq7u16huekhh5re7hl6tp5v.apps.googleusercontent.com",
    webClientId:
      "780609459655-33kqf1801palf7v922atpse13ictumgr.apps.googleusercontent.com",
    scopes: ["profile", "email", "openid"],
  });

  // Error states
  const [emailError, setEmailError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");

  // Artist-specific states
  const [storeName, setStoreName] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("");
  const [showCategoryModal, setShowCategoryModal] = useState(false);

  // Legal consent states
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyPolicyAccepted, setPrivacyPolicyAccepted] = useState(false);
  const [legalModalType, setLegalModalType] = useState<
    "privacy" | "terms" | null
  >(null);

  const [authError, setAuthError] = useState("");
  const [showCityModal, setShowCityModal] = useState(false);
  const profileRecoveryMode = profileStatus === "missing";
  const isCompletingProfile = profileRecoveryMode || !isLogin;

  // Available categories for artists - matching search page filters
  const availableCategories = [
    { id: "mariage", name: "Mariage", icon: "heart" as const },
    { id: "anniversaire", name: "Anniversaire", icon: "gift" as const },
    { id: "traiteur", name: "Traiteur", icon: "coffee" as const },
    { id: "musique", name: "Musique", icon: "music" as const },
    { id: "neggafa", name: "Neggafa", icon: "user" as const },
    { id: "conference", name: "Conference", icon: "briefcase" as const },
    { id: "evenement", name: "Evenement d'entreprise", icon: "users" as const },
    { id: "kermesse", name: "Kermesse", icon: "smile" as const },
    { id: "henna", name: "Henna", icon: "award" as const },
    { id: "photographie", name: "Photographie", icon: "camera" as const },
    { id: "animation", name: "Animation", icon: "film" as const },
    { id: "decoration", name: "Decoration", icon: "award" as const },
    { id: "buffet", name: "Buffet", icon: "coffee" as const },
  ];

  const moroccanCities = [
    "Casablanca",
    "Rabat",
    "Marrakech",
    "Fès",
    "Tanger",
    "Agadir",
    "Meknès",
    "Oujda",
    "Kenitra",
    "Tétouan",
    "El Jadida",
    "Safi",
    "Mohammédia",
    "Béni Mellal",
    "Khénifra",
    "Nador",
    "Essaouira",
    "Ouarzazate",
    "Al Hoceïma",
    "Taroudant",
  ];

  // Function to add a category
  const addCategory = (categoryName: string) => {
    if (categoryName && !categories.includes(categoryName)) {
      setCategories([...categories, categoryName]);
    }
  };

  // Function to remove a category
  const removeCategory = (category: string) => {
    setCategories(categories.filter((c) => c !== category));
  };

  // Check if artist form is valid
  const isArtistFormValid = () => {
    if (userRole !== "artist") return true;
    return (
      storeName.trim() !== "" && city.trim() !== "" && categories.length > 0
    );
  };

  // Validation functions
  const validateEmail = (email: string) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email) {
      setEmailError("Email is required");
      return false;
    }
    if (!emailRegex.test(email)) {
      setEmailError("Please enter a valid email address");
      return false;
    }
    setEmailError("");
    return true;
  };

  const validatePassword = (password: string) => {
    if (!password) {
      setPasswordError("Password is required");
      return false;
    }
    if (password.length < 6) {
      setPasswordError("Password must be at least 6 characters");
      return false;
    }
    setPasswordError("");
    return true;
  };

  const validateConfirmPassword = (
    confirmPassword: string,
    password: string,
  ) => {
    if (!isLogin) {
      if (!confirmPassword) {
        setConfirmPasswordError("Please confirm your password");
        return false;
      }
      if (confirmPassword !== password) {
        setConfirmPasswordError("Passwords do not match");
        return false;
      }
    }
    setConfirmPasswordError("");
    return true;
  };

  const validatePhoneNumber = (phone: string) => {
    const trimmed = phone.trim();
    const phoneRegex = /^\+?\d{9,15}$/;
    if (!trimmed) {
      setPhoneError("Phone number is required");
      return false;
    }
    if (!phoneRegex.test(trimmed.replace(/\s+/g, ""))) {
      setPhoneError("Please enter a valid phone number with country code");
      return false;
    }
    setPhoneError("");
    return true;
  };

  const getFriendlyAuthErrorMessage = (error: any) => {
    return getAuthErrorMessage(error);
  };

  useEffect(() => {
    StatusBar.setBarStyle("dark-content", true);
  }, []);

  // Handle Google Sign-In response
  useEffect(() => {
    if (response?.type === "success") {
      const { authentication } = response;
      handleGoogleSignIn(authentication);
    }
  }, [response]);

  // Google Sign-In Handler - authenticates with Firebase
  const handleGoogleSignIn = async (authentication: any) => {
    try {
      setGoogleLoading(true);

      // Get user info from Google
      const userInfoResponse = await fetch(
        "https://www.googleapis.com/userinfo/v2/me",
        {
          headers: { Authorization: `Bearer ${authentication.accessToken}` },
        },
      );

      const googleUser = await userInfoResponse.json();

      console.log("✅ Google user info:", googleUser);

      // Create Firebase credential from Google ID token or access token
      try {
        const credential = GoogleAuthProvider.credential(
          authentication.idToken,
          authentication.accessToken,
        );

        // Sign in with Firebase using the credential
        const firebaseResult = await signInWithCredential(auth, credential);
        const firebaseUser = firebaseResult.user;

        console.log(
          "✅ Firebase user created/authenticated:",
          firebaseUser.uid,
        );

        // Check if user already exists in Firestore
        const userDocRef = doc(db, "users", firebaseUser.uid);
        const userDocSnap = await getDoc(userDocRef);

        if (userDocSnap.exists()) {
          // User exists - this is a login
          console.log("✅ Existing user logged in with Google");
          const userData = userDocSnap.data();
          const role = typeof userData?.role === "string"
            ? userData.role.trim().toLowerCase()
            : null;
          if (role === "artist") {
            await navigateAfterAuth("/(artist)");
          } else if (role === "client") {
            await navigateAfterAuth("/(client)/(tabs)/home");
          } else {
            Alert.alert(
              "Account Role Unavailable",
              "We couldn't verify this account's role. Please contact support.",
            );
          }
          setGoogleLoading(false);
          return;
        }

        // User doesn't exist - this is a sign up, show role selection
        console.log("📝 New user - showing role selection");
        setGoogleUserData({
          email: googleUser.email,
          name: googleUser.name,
          photoURL: googleUser.picture,
          googleId: googleUser.id,
          isNewUser: true,
          firebaseUid: firebaseUser.uid,
        });
        setShowRoleSelection(true);
      } catch (firebaseError: any) {
        console.error("Google credential authentication error:", firebaseError);
        const authErrorMessage = getFriendlyAuthErrorMessage(firebaseError);
        Alert.alert("Authentication Error", authErrorMessage);
        setGoogleLoading(false);
        return;
      }

      setGoogleLoading(false);
    } catch (error) {
      console.error("Google Sign-In error:", error);
      setGoogleLoading(false);
      Alert.alert("Error", "Failed to sign in with Google. Please try again.");
    }
  };

  // Helper function to create Google user in Firestore
  const createGoogleUserInFirestore = async (
    uid: string,
    email: string,
    name: string,
    role: "client" | "artist",
    artistDetails?: {
      storeName?: string;
      city?: string;
      categories?: string[];
    },
  ) => {
    try {
      const firebaseUser = auth.currentUser;
      if (!firebaseUser || firebaseUser.uid !== uid) {
        throw new Error("The authenticated account does not match the profile ID.");
      }
      await completeProfile({
        email: email || firebaseUser.email || "",
        name: name || firebaseUser.displayName || "",
        phoneNumber: "",
        isPhoneVerified: false,
        role,
        legalConsent: {
          termsOfServiceAccepted: termsAccepted,
          privacyPolicyAccepted,
        },
        artistDetails,
      });

      console.log("✅ User created in Firestore:", uid);
    } catch (error) {
      console.error("Error creating user in Firestore:", error);
      throw error;
    }
  };

  // Handle Google Role Selection
  const handleGoogleRoleSelection = async () => {
    try {
      if (!termsAccepted || !privacyPolicyAccepted) {
        Alert.alert(
          "Terms & Privacy Policy required",
          "You must accept both the Terms of Service and Privacy Policy to create an account.",
        );
        return;
      }

      setShowRoleSelection(false);

      // If artist role is selected, show artist form
      if (userRole === "artist") {
        setShowGoogleArtistForm(true);
        return;
      }

      // For client role, register immediately
      setLoading(true);

      // Create user in Firestore with Google data
      await createGoogleUserInFirestore(
        googleUserData.firebaseUid,
        googleUserData.email,
        googleUserData.name,
        userRole,
        undefined,
      );

      setLoading(false);
      console.log(
        `✅ Google account created in Firestore! User role: ${userRole}`,
      );

      // Navigate based on role
      await navigateAfterAuth("/(client)/(tabs)/home");
    } catch (error: any) {
      setLoading(false);
      console.error("Google registration error:", error);
      Alert.alert(
        "Error",
        "Failed to create account with Google. Please try again.",
      );
    }
  };

  // Handle Google Artist Registration
  const handleGoogleArtistRegistration = async () => {
    try {
      if (!termsAccepted || !privacyPolicyAccepted) {
        Alert.alert(
          "Terms & Privacy Policy required",
          "You must accept both the Terms of Service and Privacy Policy to create an account.",
        );
        return;
      }

      // Validate artist form
      if (!storeName.trim()) {
        Alert.alert(
          "Validation Error",
          "Please enter your store/business name",
        );
        return;
      }
      if (!city.trim()) {
        Alert.alert("Validation Error", "Please enter your city");
        return;
      }
      if (categories.length === 0) {
        Alert.alert("Validation Error", "Please select at least one category");
        return;
      }

      setLoading(true);
      setShowGoogleArtistForm(false);

      // Create artist user in Firestore with Google data
      await createGoogleUserInFirestore(
        googleUserData.firebaseUid,
        googleUserData.email,
        googleUserData.name,
        "artist",
        {
          storeName: storeName.trim(),
          city: city.trim(),
          categories: categories,
        },
      );

      setLoading(false);
      console.log(`✅ Google artist account created in Firestore!`);

      // Reset artist form
      setStoreName("");
      setCity("");
      setCategories([]);

      // Navigate to artist dashboard
      await navigateAfterAuth("/(artist)");
    } catch (error: any) {
      setLoading(false);
      console.error("Google registration error:", error);
      Alert.alert(
        "Error",
        "Failed to create account with Google. Please try again.",
      );
    }
  };

  // Main Authentication Handler
  const handleAuthentication = async () => {
    try {
      if (profileRecoveryMode) {
        if (!name.trim()) {
          Alert.alert("Validation Error", "Please enter your full name");
          return;
        }
        if (!validatePhoneNumber(phoneNumber)) return;
        if (!recoveryRoleSelected) {
          Alert.alert("Choose a profile type", "Select whether you want to book or offer services.");
          return;
        }
        if (!termsAccepted || !privacyPolicyAccepted) {
          setLegalModalType(!termsAccepted ? "terms" : "privacy");
          Alert.alert(
            "Terms & Privacy Policy required",
            "You must accept both the Terms of Service and Privacy Policy to complete your profile.",
          );
          return;
        }
        if (userRole === "artist" && !isArtistFormValid()) {
          Alert.alert(
            "Validation Error",
            "Please fill in your store name, city, and at least one category",
          );
          return;
        }

        setLoading(true);
        const profile = await completeProfile({
          name,
          phoneNumber,
          isPhoneVerified: false,
          role: userRole,
          legalConsent: {
            termsOfServiceAccepted: termsAccepted,
            privacyPolicyAccepted,
          },
          artistDetails:
            userRole === "artist"
              ? { storeName, city, categories }
              : undefined,
        });
        setLoading(false);

        if (!profile.isEmailVerified) {
          router.replace("/email-verification");
        } else if (profile.role === "artist") {
          await navigateAfterAuth("/(artist)");
        } else {
          await navigateAfterAuth("/(client)/(tabs)/home");
        }
        return;
      }

      // Validate form inputs
      const isEmailValid = validateEmail(email);
      const isPasswordValid = validatePassword(password);
      const isConfirmPasswordValid = validateConfirmPassword(
        confirmPassword,
        password,
      );

      if (
        !isEmailValid ||
        !isPasswordValid ||
        (!isLogin && !isConfirmPasswordValid)
      ) {
        return;
      }

      if (isLogin) {
        // Perform login
        setLoading(true);

        const userData = await login(email, password);
        setLoading(false);

        if (!userData) return;

        if (!userData.isEmailVerified && userData.role !== "admin") {
          router.replace("/email-verification");
          return;
        }

        // Navigate based on user role
        if (userData?.role === "admin") {
          router.replace("/(admin)");
        } else if (userData?.role === "artist") {
          await navigateAfterAuth("/(artist)");
        } else if (userData?.role === "client") {
          await navigateAfterAuth("/(client)/(tabs)/home");
        } else {
          Alert.alert(
            "Account Role Unavailable",
            "We couldn't verify this account's role. Please contact support.",
          );
        }
      } else {
        // Perform registration
        if (!name.trim()) {
          Alert.alert("Validation Error", "Please enter your full name");
          return;
        }

        if (!termsAccepted || !privacyPolicyAccepted) {
          setLegalModalType(!termsAccepted ? "terms" : "privacy");
          Alert.alert(
            "Terms & Privacy Policy required",
            "You must accept both the Terms of Service and Privacy Policy to create an account.",
          );
          return;
        }

        if (!validatePhoneNumber(phoneNumber)) {
          return;
        }

        if (userRole === "artist" && !isArtistFormValid()) {
          Alert.alert(
            "Validation Error",
            "Please fill in all artist information including store name, city, and at least one category",
          );
          return;
        }

        const artistDetails =
          userRole === "artist"
            ? {
                storeName,
                city,
                categories,
              }
            : undefined;

        setLoading(true);
        await register(
          email,
          password,
          name,
          phoneNumber.trim(),
          false,
          userRole,
          {
            termsOfServiceAccepted: termsAccepted,
            privacyPolicyAccepted,
          },
          artistDetails,
        );
        setLoading(false);

        router.replace("/email-verification");
      }
    } catch (error: any) {
      setLoading(false);
      console.error("Authentication error:", error);
      if (error instanceof UserProfileMissingError) {
        setRecoveryRoleSelected(false);
        setUserRole("client");
        setName("");
        setPhoneNumber("");
        setStoreName("");
        setCity("");
        setCategories([]);
        setTermsAccepted(false);
        setPrivacyPolicyAccepted(false);
        setAuthError("");
        return;
      }
      const errorMessage = getFriendlyAuthErrorMessage(error);
      setAuthError(errorMessage);
    }
  };

  const leaveProfileRecovery = async () => {
    try {
      await logout();
      setRecoveryRoleSelected(false);
      setIsLogin(true);
      setPassword("");
      setName("");
      setPhoneNumber("");
      setStoreName("");
      setCity("");
      setCategories([]);
      setAuthError("");
    } catch (error) {
      setAuthError(getFriendlyAuthErrorMessage(error));
    }
  };

  // Handle back button
  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(client)/(tabs)/home");
    }
  };

  // Toggle Auth Mode
  const toggleAuthMode = () => {
    if (profileRecoveryMode) return;
    setIsLogin(!isLogin);
    setTermsAccepted(false);
    setPrivacyPolicyAccepted(false);
    // Clear form errors and temporary phone state when switching modes
    setEmailError("");
    setPasswordError("");
    setConfirmPasswordError("");
    setPhoneError("");
    setPhoneNumber("");
    setAuthError("");
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      {/* Decorative circle — top right accent */}
      <View style={styles.decorCircle} />

      {/* Top nav bar */}
      <View style={styles.topNav}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleBack}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={22} color="#042C57" />
        </TouchableOpacity>
        {!profileRecoveryMode && (
          <TouchableOpacity onPress={toggleAuthMode} activeOpacity={0.7}>
            <Text style={styles.navToggleText}>
              {isLogin ? "Register" : "Sign In"}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <KeyboardAwareScrollView
          enableOnAndroid={true}
          extraScrollHeight={Platform.OS === "ios" ? 64 : 100}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
          bounces={true}
        >
          {/* Page Header */}
          <View style={styles.header}>
            <Text style={styles.title}>
              {profileRecoveryMode
                ? "Complete Your Profile"
                : isLogin
                  ? "Welcome Back"
                  : "Create Your Account"}
            </Text>
            <Text style={styles.subtitle}>
              {profileRecoveryMode
                ? "Your sign-in is valid, but your profile needs to be completed before you can continue."
                : isLogin
                  ? "Sign in to access amazing events and opportunities"
                  : "Join our community of creators and event seekers"}
            </Text>
          </View>

          {/* Auth Error Banner */}
          {authError && (
            <View style={styles.authErrorBanner}>
              <Text style={styles.authErrorText}>{authError}</Text>
            </View>
          )}

          {/* Form */}
          <View style={styles.formContainer}>
            {profileRecoveryMode && (
              <View style={styles.inputContainer}>
                <Text style={styles.inputLabel}>
                  Signed in as {auth.currentUser?.email || email}
                </Text>
              </View>
            )}

            {isCompletingProfile && (
              <ModernInput
                label="Full Name"
                value={name}
                onChangeText={setName}
                placeholder="Full name"
              />
            )}

            {isCompletingProfile && (
              <>
                <ModernInput
                  label="Phone Number"
                  value={phoneNumber}
                  onChangeText={(text) => {
                    setPhoneNumber(text);
                    if (phoneError) {
                      setPhoneError("");
                    }
                  }}
                  keyboardType="phone-pad"
                  autoCapitalize="none"
                  error={phoneError}
                  placeholder="+212 6xx xxx xxx"
                />
              </>
            )}

            {!profileRecoveryMode && (
              <ModernInput
                label="Email Address"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                error={emailError}
                placeholder="Email address"
              />
            )}

            {!profileRecoveryMode && (
              <ModernInput
                label="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={true}
                error={passwordError}
                placeholder="Password"
              />
            )}

            {isLogin && !profileRecoveryMode && (
              <TouchableOpacity
                style={styles.forgotPasswordLink}
                onPress={async () => {
                  const trimmedEmail = email.trim();
                  if (!trimmedEmail) {
                    Alert.alert("Reset password", "Enter your email address first.");
                    return;
                  }
                  if (!validateEmail(trimmedEmail)) return;
                  try {
                    await resetPassword(trimmedEmail);
                    Alert.alert(
                      "Check your email",
                      "If an account exists for this email, we've sent a password reset link.",
                    );
                  } catch (error) {
                    setAuthError(getPasswordResetErrorMessage(error));
                  }
                }}
              >
                <Text style={styles.forgotPasswordText}>
                  Forgot Password?
                </Text>
              </TouchableOpacity>
            )}

            {!isLogin && !profileRecoveryMode && (
              <ModernInput
                label="Confirm Password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={true}
                error={confirmPasswordError}
                placeholder="Confirm password"
              />
            )}

            {/* Role Selection */}
            {isCompletingProfile && (
              <View style={styles.roleSection}>
                <Text style={styles.sectionTitle}>I want to...</Text>
                <View style={styles.roleContainer}>
                  <RoleCard
                    role="client"
                    title="Book a Service"
                    description="Hire artists and professionals for your event"
                    icon="bullseye"
                    active={
                      userRole === "client" &&
                      (!profileRecoveryMode || recoveryRoleSelected)
                    }
                    onPress={() => {
                      setUserRole("client");
                      if (profileRecoveryMode) setRecoveryRoleSelected(true);
                    }}
                  />
                  <RoleCard
                    role="artist"
                    title="Offer My Service"
                    description="Get hired and showcase your talent"
                    icon="palette"
                    active={
                      userRole === "artist" &&
                      (!profileRecoveryMode || recoveryRoleSelected)
                    }
                    onPress={() => {
                      setUserRole("artist");
                      if (profileRecoveryMode) setRecoveryRoleSelected(true);
                    }}
                  />
                </View>
              </View>
            )}

            {/* Artist-specific fields */}
            {isCompletingProfile && userRole === "artist" && (
              <>
                <ModernInput
                  label="Store/Business Name"
                  value={storeName}
                  onChangeText={setStoreName}
                  placeholder="Store or business name"
                />

                {/* City Selector */}
                <View style={styles.citySection}>
                  <Text style={styles.inputLabel}>City</Text>
                  <TouchableOpacity
                    style={[styles.cityInput, !city && styles.cityInputEmpty]}
                    onPress={() => setShowCityModal(true)}
                    activeOpacity={0.8}
                  >
                    {city ? (
                      <Text style={styles.citySelectedText}>{city}</Text>
                    ) : (
                      <Text style={styles.cityPlaceholder}>
                        Select your city
                      </Text>
                    )}
                    <FontAwesome5
                      name="chevron-down"
                      size={16}
                      color="#6B7280"
                    />
                  </TouchableOpacity>
                </View>

                {/* Categories */}
                <View style={styles.categorySection}>
                  <Text style={styles.inputLabel}>Categories</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.categoryScroll}
                  >
                    {availableCategories.map((cat) => {
                      const isSelected = categories.includes(cat.name);
                      return (
                        <TouchableOpacity
                          key={cat.name}
                          style={[
                            styles.categoryChip,
                            isSelected && styles.categoryChipActive,
                          ]}
                          onPress={() => {
                            if (isSelected) {
                              removeCategory(cat.name);
                            } else {
                              addCategory(cat.name);
                            }
                          }}
                        >
                          <FontAwesome5
                            name={cat.icon}
                            size={13}
                            color={isSelected ? "#ffffff" : "#4C4EC7"}
                            style={styles.categoryChipIcon}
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
                  {categories.length > 0 && (
                    <View style={styles.selectedCategoriesRow}>
                      {categories.map((cat, index) => (
                        <View key={index} style={styles.selectedCategoryTag}>
                          <Text style={styles.selectedCategoryText}>{cat}</Text>
                          <TouchableOpacity onPress={() => removeCategory(cat)}>
                            <FontAwesome5 name="times" size={12} color="#fff" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </>
            )}

            {/* City Selection Modal */}
            <Modal
              visible={showCityModal}
              animationType="slide"
              transparent={true}
            >
              <TouchableWithoutFeedback onPress={() => setShowCityModal(false)}>
                <View style={styles.modalOverlay} />
              </TouchableWithoutFeedback>
              <View style={styles.cityModalContent}>
                <Text style={styles.modalTitle}>Select City</Text>
                <ScrollView style={styles.cityList}>
                  {moroccanCities.map((cityName) => (
                    <TouchableOpacity
                      key={cityName}
                      style={styles.cityOption}
                      onPress={() => {
                        setCity(cityName);
                        setShowCityModal(false);
                      }}
                    >
                      <Text style={styles.cityOptionText}>{cityName}</Text>
                      {city === cityName && (
                        <FontAwesome5 name="check" size={16} color="#4C4EC7" />
                      )}
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            </Modal>

            {isCompletingProfile && (
              <>
                <View style={styles.termsCheckRow}>
                  <TouchableOpacity
                    style={styles.termsCheckBox}
                    activeOpacity={0.7}
                    onPress={() => setTermsAccepted((accepted) => !accepted)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: termsAccepted }}
                    accessibilityLabel="Accept Terms of Service"
                  >
                    <Ionicons
                      name={termsAccepted ? "checkbox" : "square-outline"}
                      size={22}
                      color={termsAccepted ? "#4C4EC7" : "#9CA3AF"}
                    />
                  </TouchableOpacity>
                  <Text style={styles.termsCheckText}>
                    I have read and agree to the{" "}
                    <Text
                      style={styles.legalInlineLink}
                      onPress={() => setLegalModalType("terms")}
                    >
                      Terms of Service
                    </Text>
                  </Text>
                </View>
                <View style={styles.termsCheckRow}>
                  <TouchableOpacity
                    style={styles.termsCheckBox}
                    activeOpacity={0.7}
                    onPress={() => setPrivacyPolicyAccepted((accepted) => !accepted)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: privacyPolicyAccepted }}
                    accessibilityLabel="Accept Privacy Policy"
                  >
                    <Ionicons
                      name={privacyPolicyAccepted ? "checkbox" : "square-outline"}
                      size={22}
                      color={privacyPolicyAccepted ? "#4C4EC7" : "#9CA3AF"}
                    />
                  </TouchableOpacity>
                  <Text style={styles.termsCheckText}>
                    I have read and agree to the{" "}
                    <Text
                      style={styles.legalInlineLink}
                      onPress={() => setLegalModalType("privacy")}
                    >
                      Privacy Policy
                    </Text>
                  </Text>
                </View>
              </>
            )}

            {/* Padding spacer before submit button */}
            <View style={styles.submitButtonSpacer} />

            {/* Primary Submit Button */}
            <ModernButton
              title={
                profileRecoveryMode
                  ? "Complete Profile"
                  : isLogin
                    ? "Sign In"
                    : "Create Account"
              }
              onPress={handleAuthentication}
              loading={loading}
              style={styles.submitButton}
            />

            {!profileRecoveryMode && (
              <View style={styles.dividerContainer}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>OR</Text>
                <View style={styles.dividerLine} />
              </View>
            )}

            {/* Google Sign-In — card style with arrow */}
            {/*
            <TouchableOpacity
              style={styles.socialButton}
              onPress={() => promptAsync()}
              disabled={!request || googleLoading}
              activeOpacity={0.85}
            >
              {googleLoading ? (
                <ActivityIndicator color="#4285F4" size="small" />
              ) : (
                <>
                  <Image
                    source={{
                      uri: "https://developers.google.com/identity/images/g-logo.png",
                    }}
                    style={styles.socialIcon}
                  />
                  <Text style={styles.socialButtonText}>
                    Continue with Google
                  </Text>
                  <Ionicons
                    name="arrow-forward"
                    size={18}
                    color="#9CA3AF"
                    style={styles.socialArrow}
                  />
                </>
              )}
            </TouchableOpacity>
            */}

            {profileRecoveryMode ? (
              <TouchableOpacity onPress={leaveProfileRecovery} style={styles.toggleContainer}>
                <Text style={styles.toggleLink}>This isn&apos;t your account? Sign out</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.toggleContainer}>
                <Text style={styles.toggleText}>
                  {isLogin
                    ? "Don't have an account? "
                    : "Already have an account? "}
                </Text>
                <TouchableOpacity onPress={toggleAuthMode}>
                  <Text style={styles.toggleLink}>
                    {isLogin ? "Sign Up" : "Sign In"}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            </View>
            </KeyboardAwareScrollView>
      </TouchableWithoutFeedback>

      {/* Legal document modal (Privacy Policy / Terms of Service) */}
      <Modal
        visible={legalModalType !== null}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setLegalModalType(null)}
      >
        <View style={styles.legalModalOverlay}>
          <View style={styles.legalModalContainer}>
            <View style={styles.legalModalHeader}>
              <Text style={styles.legalModalTitle}>
                {legalModalType === "privacy"
                  ? "Privacy Policy"
                  : "Terms of Service"}
              </Text>
              <TouchableOpacity
                onPress={() => setLegalModalType(null)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="close" size={26} color="#042C57" />
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.legalModalBody}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.legalModalBodyContent}
            >
              {(legalModalType === "privacy"
                ? privacyPolicySections
                : termsOfServiceSections
              ).map((section, index) => (
                <View key={index} style={styles.legalSectionCard}>
                  <Text style={styles.legalSectionTitle}>
                    {section.title}
                  </Text>
                  <Text style={styles.legalSectionContent}>
                    {section.content}
                  </Text>
                </View>
              ))}
            </ScrollView>

            <View style={styles.legalModalActions}>
              <TouchableOpacity
                style={[styles.legalRefuseButton]}
                onPress={() => {
                  if (legalModalType === "terms") setTermsAccepted(false);
                  if (legalModalType === "privacy") setPrivacyPolicyAccepted(false);
                  setLegalModalType(null);
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.legalRefuseText}>Refuse</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.legalAcceptButton}
                onPress={() => {
                  if (legalModalType === "terms") setTermsAccepted(true);
                  if (legalModalType === "privacy") setPrivacyPolicyAccepted(true);
                  setLegalModalType(null);
                }}
                activeOpacity={0.8}
              >
                <Text style={styles.legalAcceptText}>Accept</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  // ── Shell ──────────────────────────────────────────
  container: {
    flex: 1,
    backgroundColor: "#FFFFF0",
  },

  // Decorative circle in top-right (like the yellow quarter-circle in the image)
  decorCircle: {
    position: "absolute",
    top: -width * 0.18,
    right: -width * 0.18,
    width: width * 0.55,
    height: width * 0.55,
    borderRadius: width * 0.275,
    backgroundColor: "#FFFFF0", // soft indigo tint — matches brand palette
    zIndex: 0,
  },

  // ── Top Nav ────────────────────────────────────────
  topNav: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 52,
    paddingHorizontal: 24,
    zIndex: 10,
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
  },

  navToggleText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#4C4EC7",
    letterSpacing: 0.2,
  },

  // ── Scroll / Header ────────────────────────────────
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 28,
    paddingTop: 120,
    paddingBottom: 120,
  },

  header: {
    marginBottom: 42,
    paddingBottom: 8,
  },

  logoContainer: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 28,
    shadowColor: "#4C4EC7",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 6,
    borderWidth: 1.5,
    borderColor: "#E0E7FF",
  },

  logoImage: {
    width: 50,
    height: 50,
    borderRadius: 25,
  },

  title: {
    fontSize: 40,
    fontWeight: "900",
    color: "#042C57",
    marginBottom: 14,
    letterSpacing: -1.2,
    lineHeight: 44,
  },

  subtitle: {
    fontSize: 16,
    color: "#6B7280",
    lineHeight: 24,
    maxWidth: "90%",
    fontWeight: "500",
  },

  // ── Form ───────────────────────────────────────────
  formContainer: {
    // flat — no card shadow, matches the image's open layout
  },

  inputContainer: {
    marginBottom: 18,
  },

  inputLabel: {
    fontSize: 14,
    color: "#042C57",
    marginBottom: 8,
    fontWeight: "700",
    letterSpacing: 0.3,
  },

  inputWrapper: {
    position: "relative",
    justifyContent: "center",
  },

  input: {
    backgroundColor: "#FFFFF0",
    borderRadius: 16,
    paddingHorizontal: 20,
    paddingVertical: 18,
    color: "#042C57",
    fontSize: 16,
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    fontWeight: "500",
  },

  inputWithAction: {
    paddingRight: 56,
  },

  inputAction: {
    position: "absolute",
    right: 18,
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
  },

  inputFocused: {
    borderColor: "#4C4EC7",
    backgroundColor: "#FFFFF0",
    shadowColor: "#4C4EC7",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },

  inputError: {
    borderColor: "#EF4444",
    backgroundColor: "#FEF2F2",
  },

  errorText: {
    color: "#EF4444",
    fontSize: 12,
    marginTop: 5,
    marginLeft: 4,
  },

  // ── Auth Errors ─────────────────────────────────────
  authErrorBanner: {
    backgroundColor: "#FEF2F2",
    borderLeftWidth: 4,
    borderLeftColor: "#EF4444",
    padding: 12,
    marginBottom: 20,
    borderRadius: 8,
    marginHorizontal: 24,
  },

  authErrorText: {
    color: "#B91C1C",
    fontSize: 14,
    fontWeight: "500",
  },

  // ── Buttons ────────────────────────────────────────
  button: {
    borderRadius: 16,
    paddingVertical: 18,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 56,
    shadowColor: "#042C57",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 4,
  },

  buttonPrimary: {
    backgroundColor: "#042C57",
    shadowColor: "#042C57",
    shadowOpacity: 0.15,
  },

  buttonSecondary: {
    backgroundColor: "#FFFFF0",
  },

  buttonOutline: {
    backgroundColor: "transparent",
    borderWidth: 2.5,
    borderColor: "#4C4EC7",
  },

  buttonText: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  buttonTextOutline: {
    color: "#4C4EC7",
  },

  submitButton: {
    marginBottom: 24,
  },

  // ── Divider ────────────────────────────────────────
  dividerContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },

  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#FFFFF0",
  },

  dividerText: {
    marginHorizontal: 14,
    fontSize: 13,
    color: "#D1D5DB",
    fontWeight: "600",
  },

  // ── Social Button (Google) ─────────────────────────
  // Matches image: outlined row card with arrow on right
  socialButton: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFF0",
    borderRadius: 16,
    paddingVertical: 17,
    paddingHorizontal: 20,
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },

  socialIcon: {
    width: 24,
    height: 24,
    marginRight: 16,
  },

  socialButtonText: {
    flex: 1,
    fontSize: 16,
    fontWeight: "700",
    color: "#042C57",
  },

  socialArrow: {
    marginLeft: 8,
  },

  // ── Toggle ─────────────────────────────────────────
  toggleContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 24,
  },

  toggleText: {
    color: "#6B7280",
    fontSize: 15,
    fontWeight: "500",
  },

  toggleLink: {
    color: "#4C4EC7",
    fontWeight: "700",
    fontSize: 15,
    marginLeft: 4,
  },

  // ── Legal Consent ─────────────────────────────
  termsCheckRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginTop: 12,
    paddingHorizontal: 4,
    gap: 10,
  },

  termsCheckBox: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },

  termsCheckText: {
    flex: 1,
    color: "#4B5563",
    fontSize: 13,
    lineHeight: 19,
  },

  legalInlineLink: {
    color: "#4C4EC7",
    fontWeight: "600",
    textDecorationLine: "underline",
  },

  forgotPasswordLink: {
    marginTop: 16,
    paddingHorizontal: 24,
    alignSelf: "center",
  },

  forgotPasswordText: {
    color: "#4C4EC7",
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
  },

  // Legal document modal
  legalModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.6)",
    justifyContent: "flex-end",
  },

  legalModalContainer: {
    backgroundColor: "#FFFFF0",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: height * 0.85,
    paddingBottom: 28,
  },

  legalModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#EEF2F7",
  },

  legalModalTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: "#042C57",
  },

  legalModalBody: {
    maxHeight: height * 0.55,
  },

  legalModalBodyContent: {
    padding: 20,
    gap: 16,
  },

  legalSectionCard: {
    backgroundColor: "#FFFFF0",
    borderRadius: 12,
    padding: 16,
  },

  legalSectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#042C57",
    marginBottom: 8,
  },

  legalSectionContent: {
    fontSize: 13,
    lineHeight: 20,
    color: "#4B5563",
  },

  legalModalActions: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#EEF2F7",
  },

  legalRefuseButton: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    backgroundColor: "#FFFFF0",
    alignItems: "center",
    justifyContent: "center",
  },

  legalRefuseText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#6B7280",
  },

  legalAcceptButton: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    backgroundColor: "#4C4EC7",
    alignItems: "center",
    justifyContent: "center",
  },

  legalAcceptText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#FFFFFF",
  },

  // ── Role Cards ─────────────────────────────────────
  roleSection: {
    marginBottom: 24,
  },

  sectionTitle: {
    fontSize: 17,
    color: "#042C57",
    fontWeight: "800",
    marginBottom: 16,
    letterSpacing: -0.3,
  },

  roleContainer: {
    gap: 14,
  },

  roleCard: {
    backgroundColor: "#FFFFF0",
    borderRadius: 18,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 1,
  },

  roleCardActive: {
    borderColor: "#4C4EC7",
    backgroundColor: "#FFFFF0",
    shadowColor: "#4C4EC7",
    shadowOpacity: 0.08,
  },

  roleIconContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 16,
    shadowColor: "#4C4EC7",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },

  roleIcon: {
    fontSize: 26,
  },

  roleContent: {
    flex: 1,
  },

  roleTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#042C57",
    marginBottom: 4,
  },

  roleTitleActive: {
    color: "#4C4EC7",
  },

  roleDescription: {
    fontSize: 13,
    color: "#6B7280",
    lineHeight: 18,
    fontWeight: "500",
  },

  roleCheckmark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#4C4EC7",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#4C4EC7",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 3,
  },

  checkmarkIcon: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "bold",
  },

  // ── Artist Section ─────────────────────────────────
  artistSection: {
    marginBottom: 20,
  },

  // ── Modals ─────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },

  modalContent: {
    backgroundColor: "#FFFFF0",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: height * 0.72,
  },

  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 18,
  },

  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#042C57",
  },

  modalCloseIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
  },

  modalCloseIconText: {
    fontSize: 22,
    color: "#6B7280",
    lineHeight: 26,
  },

  categoryList: {
    maxHeight: 400,
  },

  categoryOption: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    borderRadius: 12,
    marginBottom: 6,
    backgroundColor: "#FFFFF0",
  },

  categoryOptionSelected: {
    backgroundColor: "#FFFFF0",
    borderWidth: 1.5,
    borderColor: "#4C4EC7",
  },

  categoryOptionIcon: {
    fontSize: 22,
    marginRight: 14,
  },

  categoryOptionText: {
    fontSize: 15,
    color: "#042C57",
    fontWeight: "500",
    flex: 1,
  },

  categoryOptionTextSelected: {
    color: "#4C4EC7",
    fontWeight: "700",
  },

  categoryCheckmark: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#4C4EC7",
    justifyContent: "center",
    alignItems: "center",
  },

  categoryCheckmarkText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "bold",
  },

  modalDoneButton: {
    marginTop: 16,
  },

  modalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFFFF0",
    justifyContent: "center",
    alignItems: "center",
  },

  modalCloseText: {
    fontSize: 20,
    color: "#6B7280",
    fontWeight: "600",
  },

  modalSubtitle: {
    fontSize: 14,
    color: "#9CA3AF",
    textAlign: "center",
    marginBottom: 20,
    lineHeight: 20,
  },

  roleSelectionContainer: {
    marginBottom: 20,
    gap: 10,
  },

  // ── Submit Button Spacing ───────────────────────────
  submitButtonSpacer: {
    height: 24,
  },

  submitButtonContainer: {
    marginHorizontal: 0,
  },

  // ── Artist Section ─────────────────────────────────
  citySection: {
    marginBottom: 20,
  },

  cityInput: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#FFFFF0",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "#E5E7EB",
    paddingHorizontal: 20,
    paddingVertical: 18,
  },

  cityInputEmpty: {
    borderColor: "#E5E7EB",
  },

  citySelectedText: {
    fontSize: 16,
    color: "#042C57",
    fontWeight: "500",
  },

  cityPlaceholder: {
    fontSize: 16,
    color: "#B0B8C1",
  },

  categorySection: {
    marginTop: 8,
  },

  categoryScroll: {
    gap: 10,
    paddingRight: 20,
  },

  categoryChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFF0",
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderWidth: 1.5,
    borderColor: "#C7D2FE",
  },

  categoryChipActive: {
    backgroundColor: "#4C4EC7",
    borderColor: "#4C4EC7",
  },

  categoryChipIcon: {
    marginRight: 8,
  },

  categoryChipText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#4C4EC7",
  },

  categoryChipTextActive: {
    color: "#ffffff",
  },

  selectedCategoriesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },

  selectedCategoryTag: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#4C4EC7",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },

  selectedCategoryText: {
    color: "#fff",
    fontSize: 13,
    fontWeight: "600",
  },

  // ── City Modal ─────────────────────────────────────
  cityModalContent: {
    backgroundColor: "#FFFFF0",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: height * 0.6,
  },

  cityList: {
    maxHeight: 400,
  },

  cityOption: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 12,
    marginBottom: 6,
    backgroundColor: "#FFFFF0",
  },

  cityOptionSelected: {
    backgroundColor: "#FFFFF0",
  },

  cityOptionText: {
    fontSize: 16,
    color: "#042C57",
    fontWeight: "500",
  },

  cityOptionTextSelected: {
    color: "#4C4EC7",
    fontWeight: "700",
  },
});
