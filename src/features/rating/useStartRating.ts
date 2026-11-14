import { useCallback } from 'react';
import { useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { selectIsAuthenticated } from '../../store/slices/authSlice';
import type { RootStackParamList } from '../../types/navigation';
import { useRatingIntent } from './ratingIntent';

/**
 * The "Rate" entry points: open the receipt scanner, or — for a guest — log in
 * first. App.tsx opens the scanner once the login completes.
 */
export function useStartRating() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isAuthenticated = useSelector(selectIsAuthenticated);

  return useCallback(() => {
    if (isAuthenticated) {
      navigation.navigate('RateScan');
      return;
    }
    const intent = useRatingIntent.getState();
    intent.setPending({ kind: 'scan' });
    intent.markLoginShown();
    navigation.navigate('Login');
  }, [isAuthenticated, navigation]);
}
