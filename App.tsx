import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';

import {
  NavigationContainer,
  StackActions,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';

import { Provider, useDispatch, useSelector } from 'react-redux';
import { PersistGate } from 'redux-persist/integration/react';

import { store, persistor } from './src/store';
import type { AppDispatch } from './src/store';

import RootStackNavigator from './src/navigation/RootStackNavigator';
import type { RootStackParamList } from './src/types/navigation';
import { setUnauthorizedHandler } from './src/services/api';
import {
  clearUser,
  selectIsAuthenticated,
  selectUser,
} from './src/store/slices/authSlice';
import {
  parseRatingDeepLink,
  useRatingIntent,
} from './src/features/rating/ratingIntent';
import { parseProductDeepLink } from './src/features/deeplink/productLink';
import { Colors } from './src/theme';

import {
  bootstrapFirebaseMessaging,
  setupForegroundNotificationListener,
} from './src/services/firebase/messaging';

import { initializeLanguage } from './src/localizations/i18n';
import ForceUpdateGate from './src/components/ForceUpdateGate';
import { PostHogProvider, usePostHog } from 'posthog-react-native';
import { posthog } from './src/config/posthog';

const navigationRef = createNavigationContainerRef<RootStackParamList>();

/**
 * Keeps the persisted PostHog client aligned with the authenticated account.
 * This boundary runs when auth is established (including a restored session),
 * rather than at individual event or error call sites.
 */
const PostHogIdentity: React.FC = () => {
  const posthogClient = usePostHog();
  const user = useSelector(selectUser);
  const previousUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const userId = user?.id ?? null;

    if (previousUserId.current && previousUserId.current !== userId) {
      posthogClient.reset();
    }

    if (user) {
      posthogClient.identify(user.id, {
        ...(user.email ? { email: user.email } : {}),
        ...(user.name ? { name: user.name } : {}),
        role: user.role,
        ...(user.customerType ? { customer_type: user.customerType } : {}),
        is_member: user.isMember,
      });
    }

    previousUserId.current = userId;
  }, [posthogClient, user]);

  return <RootStackNavigator />;
};

const AppInner: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();

  // A 401 on a signed-in request means the session is over (token expired or
  // revoked): api.ts has already dropped the token; forget the account and
  // send the customer to log in again.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      dispatch(clearUser());
      // Wait a tick for the navigator to swap to the guest stack, which is
      // the one that has Login.
      setTimeout(() => {
        if (navigationRef.isReady()) {
          navigationRef.reset({
            index: 1,
            routes: [{ name: 'Main' }, { name: 'Login' }],
          });
        }
      }, 0);
    });
    return () => setUnauthorizedHandler(null);
  }, [dispatch]);

  useEffect(() => {
    let unsubscribeForeground: () => void = () => {};
    let isMounted = true;

    const initializeFirebase = async () => {
      try {
        await bootstrapFirebaseMessaging(dispatch);

        if (isMounted) {
          unsubscribeForeground = setupForegroundNotificationListener(dispatch);
        }
      } catch (error) {
        console.warn('[App] Firebase setup error:', error);
      }
    };

    initializeFirebase();

    return () => {
      isMounted = false;
      unsubscribeForeground();
    };
  }, [dispatch]);

  // ── Invoice rating: deep link + "log in, then come back" ───────────────────
  // A pending intent (set by a rating link — the receipt QR
  // https://m-eyewear.com/rate/… or `moptic://rate?code=…` — or by a guest
  // tapping Rate) is acted on as soon as it can be: signed in → open it;
  // guest → send to Login once (after the splash), and open it after login.
  const isAuthenticated = useSelector(selectIsAuthenticated);
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  const flushRatingIntent = useCallback(() => {
    if (!navigationRef.isReady()) return;
    const intents = useRatingIntent.getState();
    if (!intents.pending) return;

    if (isAuthenticatedRef.current) {
      const intent = intents.take();
      if (intent?.kind === 'code') {
        // push, not navigate: a second link must not reuse a form that is
        // already open for another invoice.
        navigationRef.dispatch(
          StackActions.push('RateInvoice', { code: intent.code }),
        );
      } else if (intent?.kind === 'scan') {
        navigationRef.navigate('RateScan');
      }
      return;
    }

    if (intents.pending.loginShown) return;
    const current = navigationRef.getCurrentRoute()?.name;
    // The splash replaces itself with Main; Login has to go on top of that.
    if (!current || current === 'Splash') return;
    intents.markLoginShown();
    if (current !== 'Login') navigationRef.navigate('Login');
  }, []);

  // ── Product links: https://mopticstore.com/<en|km>/products/<slug> ─────────
  // No sign-in needed; held only until navigation is up and past the splash
  // (which replaces itself with Main and would otherwise land on top).
  const pendingProductSlug = useRef<string | null>(null);

  const flushProductLink = useCallback(() => {
    const slug = pendingProductSlug.current;
    if (!slug || !navigationRef.isReady()) return;
    const current = navigationRef.getCurrentRoute()?.name;
    if (!current || current === 'Splash') return;
    pendingProductSlug.current = null;
    // push, not navigate: a second link opens its own page.
    navigationRef.dispatch(StackActions.push('GlassDetail', { slug }));
  }, []);

  useEffect(() => {
    const handleUrl = (url: string | null) => {
      const slug = parseProductDeepLink(url);
      if (slug) {
        pendingProductSlug.current = slug;
        flushProductLink();
        return;
      }
      const code = parseRatingDeepLink(url);
      if (!code) return;
      useRatingIntent.getState().setPending({ kind: 'code', code });
      flushRatingIntent();
    };
    Linking.getInitialURL()
      .then(handleUrl)
      .catch(() => {});
    const sub = Linking.addEventListener('url', e => handleUrl(e.url));
    return () => sub.remove();
  }, [flushRatingIntent, flushProductLink]);

  // Signing in swaps the navigator to the authenticated stack; wait a tick
  // for it, then open what the guest was trying to rate.
  useEffect(() => {
    if (!isAuthenticated) return;
    const timer = setTimeout(flushRatingIntent, 0);
    return () => clearTimeout(timer);
  }, [isAuthenticated, flushRatingIntent]);

  // React Navigation 7 is not autocaptured by PostHog, so screen views are
  // sent from here. Only the route name goes out — params can carry whole
  // objects (an invoice, a product) that do not belong in analytics.
  const lastScreen = useRef<string | undefined>(undefined);
  const trackScreen = () => {
    const name = navigationRef.getCurrentRoute()?.name;
    if (name && name !== lastScreen.current) {
      posthog?.screen(name);
      lastScreen.current = name;
    }
  };

  const onNavigationChange = () => {
    trackScreen();
    flushRatingIntent();
    flushProductLink();
  };

  return (
    <NavigationContainer
      ref={navigationRef}
      onReady={onNavigationChange}
      onStateChange={onNavigationChange}
    >
      <StatusBar
        barStyle="dark-content"
        backgroundColor="transparent"
        translucent
      />

      {posthog ? (
        <PostHogProvider
          client={posthog}
          // Screens are tracked above; the built-in tracker does not work
          // with React Navigation 7.
          autocapture={{ captureScreens: false, captureTouches: false }}
        >
          <PostHogIdentity />
        </PostHogProvider>
      ) : (
        <RootStackNavigator />
      )}
    </NavigationContainer>
  );
};

// ─── Root app ────────────────────────────────────────────────

function App(): React.JSX.Element {
  const [languageReady, setLanguageReady] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const prepareLocalization = async () => {
      try {
        await initializeLanguage();
      } finally {
        if (isMounted) {
          setLanguageReady(true);
        }
      }
    };

    prepareLocalization();

    return () => {
      isMounted = false;
    };
  }, []);

  if (!languageReady) {
    return (
      <View style={styles.loadingContainer}>
        <StatusBar
          barStyle="dark-content"
          backgroundColor="transparent"
          translucent
        />

        <ActivityIndicator size="large" />
      </View>
    );
  }

  return (
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
        <GestureHandlerRootView style={styles.root}>
          <SafeAreaProvider>
            <BottomSheetModalProvider>
              <ForceUpdateGate>
                <AppInner />
              </ForceUpdateGate>
            </BottomSheetModalProvider>
          </SafeAreaProvider>
        </GestureHandlerRootView>
      </PersistGate>
    </Provider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.primary,
  },

  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
});

export default App;
