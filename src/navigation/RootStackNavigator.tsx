import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';

import { selectIsAuthenticated } from '../store/slices/authSlice';
import BottomTabNavigator from './BottomTabNavigator';
import GlassDetailScreen from '../screens/GlassDetailScreen';
import SplashScreen from '../screens/SplashScreen';
import LoginScreen from '../screens/LoginScreen';
import type { RootStackParamList } from '../types/navigation';
import ProductImageViewScreen from '../screens/ImageViewFullScreen';
import NotificationSettingsScreen from '../screens/NotificationSettingScreen';
import SupportScreen from '../screens/SupportScreen';
import NotificationListScreen from '../screens/NotificationScreen';
import PrivacyPolicyScreen from '../screens/PrivacyPolicyScreen';
import FavoritesScreen from '../screens/FavoritesScreen';
import TermsAndConditionsScreen from '../screens/TermsAndConditionsScreen';
import EditProfileScreen from '../screens/EditProfileScreen';
import PointsMemberScreen from '../screens/PointsMemberScreen';
import RewardScreen from '../screens/RewardScreen';
import PrescriptionDetailScreen from '../screens/PrescriptionDetailScreen';
import InvoiceDetailScreen from '../screens/InvoiceDetailScreen';
import GlassesListScreen from '../screens/GlassesListScreen';
import SearchResultScreen from '../screens/SearchResultScreen';
import SearchScreen from '../screens/SearchScreen';
import ScanScreen from '../screens/ScanScreen';
import RateScanScreen from '../screens/RateScanScreen';
import RateInvoiceScreen from '../screens/RateInvoiceScreen';

// Loaded on first open: the try-on pulls in three.js, R3F and the camera, none
// of which the rest of the app needs at startup.
const getTryOnScreen = () => require('../features/try-on/ui/TryOnScreen').default;

const Stack = createNativeStackNavigator<RootStackParamList>();

const RootStackNavigator: React.FC = () => {
  const isAuthenticated = useSelector(selectIsAuthenticated);

  return (
    <Stack.Navigator screenOptions={{ headerShown: false, animation: 'fade' }}>
      {isAuthenticated ? (
        // ── Authenticated stack — first screen is Main ──────────
        <>
          <Stack.Screen name="Main" component={BottomTabNavigator} />
          <Stack.Screen
            name="GlassDetail"
            component={GlassDetailScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="Favorites"
            component={FavoritesScreen}
            options={{ headerShown: false, animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="ProductImageView"
            component={ProductImageViewScreen}
            options={{ animation: 'fade_from_bottom' }}
          />
          <Stack.Screen
            name="NotificationSetting"
            component={NotificationSettingsScreen}
            options={{
              title: 'Notifications',
            }}
          />

          <Stack.Screen
            name="Support"
            component={SupportScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="NotificationList"
            component={NotificationListScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="Privacy"
            component={PrivacyPolicyScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="Terms"
            component={TermsAndConditionsScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="EditProfile"
            component={EditProfileScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="PointMember"
            component={PointsMemberScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="Reward"
            component={RewardScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="PrescriptionDetail"
            component={PrescriptionDetailScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />

          <Stack.Screen
            name="InvoiceDetail"
            component={InvoiceDetailScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="GlassesList"
            component={GlassesListScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="SearchScreen"
            component={SearchScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="SearchResult"
            component={SearchResultScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="Scan"
            component={ScanScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="TryOn"
            getComponent={getTryOnScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_bottom',
              gestureEnabled: false,
            }}
          />
          {/* Rating a purchase needs the customer's token; guests are sent to
              Login first and brought back (see features/rating). */}
          <Stack.Screen
            name="RateScan"
            component={RateScanScreen}
            options={{ headerShown: false, animation: 'slide_from_bottom' }}
          />
          <Stack.Screen
            name="RateInvoice"
            component={RateInvoiceScreen}
            options={{ headerShown: false, animation: 'slide_from_right' }}
          />
        </>
      ) : (
        // ── Unauthenticated stack — Splash → Main, Login reachable from Profile
        <>
          <Stack.Screen name="Splash" component={SplashScreen} />
          <Stack.Screen name="Main" component={BottomTabNavigator} />
          <Stack.Screen
            name="GlassDetail"
            component={GlassDetailScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="Favorites"
            component={FavoritesScreen}
            options={{ headerShown: false, animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="ProductImageView"
            component={ProductImageViewScreen}
            options={{ animation: 'fade_from_bottom' }}
          />
          <Stack.Screen
            name="Login"
            component={LoginScreen}
            options={{ animation: 'slide_from_right' }}
          />
          <Stack.Screen
            name="NotificationSetting"
            component={NotificationSettingsScreen}
            options={{
              title: 'Notifications',
            }}
          />
          <Stack.Screen
            name="GlassesList"
            component={GlassesListScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="Scan"
            component={ScanScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="TryOn"
            getComponent={getTryOnScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_bottom',
              gestureEnabled: false,
            }}
          />
          {/* Guests browse the catalogue, so search works without an account. */}
          <Stack.Screen
            name="SearchScreen"
            component={SearchScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="SearchResult"
            component={SearchResultScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          {/* The Profile tab lists these for guests too, and the policies must
              be readable without an account (App Review checks this). */}
          <Stack.Screen
            name="Support"
            component={SupportScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="Privacy"
            component={PrivacyPolicyScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="Terms"
            component={TermsAndConditionsScreen}
            options={{
              headerShown: false,
              animation: 'slide_from_right',
            }}
          />
        </>
      )}
    </Stack.Navigator>
  );
};

export default RootStackNavigator;
