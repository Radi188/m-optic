import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  AppState,
  Easing,
  Image,
  StyleSheet,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Ionicons from '@react-native-vector-icons/ionicons';
import Svg, { Circle } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { Camera, type CameraRef, type Point } from 'react-native-vision-camera';

import AppText from '../components/AppText';
import { BorderRadius, Colors, FontSize, Spacing } from '../theme';
import type { RootStackParamList } from '../types/navigation';
import PermissionGate, {
  useCameraPermission,
} from '../features/try-on/ui/PermissionGate';
import {
  useQrScannerOutput,
  type QrRead,
} from '../features/rating/useQrScannerOutput';
import { RatingError, ratingController } from '../controller/ratingController';
import {
  ratingErrorCopy,
  type RatingErrorCopy,
} from '../features/rating/ratingErrorCopy';

// ─── Geometry ────────────────────────────────────────────────────────────────
const FRAME = 264; // the idle viewfinder
const CORNER = 42; // bracket arm length
const STROKE = 6;
const RADIUS = 18;
/** Room between a caught code and its brackets. */
const CATCH_PAD = 10;
/** Caught brackets are drawn at this fraction of their size, at most/least. */
const MIN_SCALE = 0.42;
const MAX_SCALE = 0.75;
const RING = 76; // verifying spinner

// ─── Timing (matched to the reference recording) ─────────────────────────────
const LOCK_MS = 240; // brackets close onto the code
const SPINNER_DELAY_MS = 360; // the catch holds before the check starts
const MIN_VERIFY_MS = 1000; // spinner stays at least this long after a read
const RESULT_MS = 320;
const RESCAN_COOLDOWN_MS = 1200; // ignore the same code still in view

const DIM_VERIFY = 0.32;
const DIM_RESULT = 0.86;

type Rect = { left: number; top: number; right: number; bottom: number };
type CornerPos = 'tl' | 'tr' | 'bl' | 'br';
type Stage = 'scanning' | 'verifying' | 'result';

const CORNERS: { pos: CornerPos; box: ViewStyle; arms: ViewStyle }[] = [
  { pos: 'tl', box: { top: 0, left: 0 }, arms: { borderTopWidth: STROKE, borderLeftWidth: STROKE, borderTopLeftRadius: RADIUS } },
  { pos: 'tr', box: { top: 0, right: 0 }, arms: { borderTopWidth: STROKE, borderRightWidth: STROKE, borderTopRightRadius: RADIUS } },
  { pos: 'bl', box: { bottom: 0, left: 0 }, arms: { borderBottomWidth: STROKE, borderLeftWidth: STROKE, borderBottomLeftRadius: RADIUS } },
  { pos: 'br', box: { bottom: 0, right: 0 }, arms: { borderBottomWidth: STROKE, borderRightWidth: STROKE, borderBottomRightRadius: RADIUS } },
];

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Padded bounding box of the code's corners, or null if it isn't usable. */
function boundsOf(points: Point[], view: { width: number; height: number }): Rect | null {
  const pts = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (pts.length < 2) return null;
  const rect = {
    left: Math.min(...pts.map(p => p.x)) - CATCH_PAD,
    right: Math.max(...pts.map(p => p.x)) + CATCH_PAD,
    top: Math.min(...pts.map(p => p.y)) - CATCH_PAD,
    bottom: Math.max(...pts.map(p => p.y)) + CATCH_PAD,
  };
  const cx = (rect.left + rect.right) / 2;
  const cy = (rect.top + rect.bottom) / 2;
  const size = Math.max(rect.right - rect.left, rect.bottom - rect.top);
  // Off screen or absurd: the conversion went wrong; don't chase it.
  if (cx < 0 || cy < 0 || cx > view.width || cy > view.height || size < 24) return null;
  return rect;
}

// ─── Verifying spinner: a brand arc around the logo ──────────────────────────

const R = (RING - 6) / 2;
const CIRC = 2 * Math.PI * R;

const VerifyRing: React.FC<{ spin: Animated.Value }> = ({ spin }) => {
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View style={styles.ring}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg width={RING} height={RING}>
          <Circle cx={RING / 2} cy={RING / 2} r={R} stroke="rgba(255,255,255,0.35)" strokeWidth={5} fill="none" />
          <Circle
            cx={RING / 2}
            cy={RING / 2}
            r={R}
            stroke={Colors.primary}
            strokeWidth={5}
            strokeLinecap="round"
            strokeDasharray={`${CIRC * 0.3} ${CIRC}`}
            fill="none"
          />
        </Svg>
      </Animated.View>
      <View style={styles.ringCenter}>
        <Image
          source={require('../assets/logo_icon_transparent.png')}
          style={styles.ringLogo}
          resizeMode="contain"
        />
      </View>
    </View>
  );
};

/**
 * Rate › scan the QR printed on the receipt.
 *
 *   scanning  — four white brackets over the live camera
 *   catch     — the brackets close onto the code where it is on screen,
 *               shrinking as they go
 *   verifying — the view dims a little and a ring spins on the code while
 *               POST /ratings/scan checks it
 *   then      — valid / already rated → the form opens with that answer;
 *               otherwise a dark overlay with the reason and Rescan
 * Reduce Motion: brackets fade in place; no travel or bounce.
 */
const RateScanScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const permission = useCameraPermission();
  const cameraRef = useRef<CameraRef>(null);

  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then(setReduceMotion)
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => sub.remove();
  }, []);

  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('scanning');
  const [target, setTarget] = useState<{ rect: Rect; scale: number } | null>(null);
  const [result, setResult] = useState<RatingErrorCopy | null>(null);

  const granted = permission.state === 'granted';
  const active = isFocused && appActive && granted && !cameraError;

  // ── Layout (camera preview and overlay share the root's coordinates) ──────
  const viewSize = useRef({ width: 0, height: 0 });
  const onRootLayout = useCallback((e: LayoutChangeEvent) => {
    viewSize.current = e.nativeEvent.layout;
  }, []);
  const framePos = useRef({ x: 0, y: 0 });
  const onFrameLayout = useCallback((e: LayoutChangeEvent) => {
    framePos.current = { x: e.nativeEvent.layout.x, y: e.nativeEvent.layout.y };
  }, []);

  // ── Animated values (all native-driven) ────────────────────────────────────
  const intro = useRef(new Animated.Value(0)).current;
  const camera = useRef(new Animated.Value(0)).current;
  const lock = useRef(new Animated.Value(0)).current; // brackets: frame → code
  const verify = useRef(new Animated.Value(0)).current; // light dim + ring
  const spin = useRef(new Animated.Value(0)).current; // ring rotation
  const resultAnim = useRef(new Animated.Value(0)).current; // dark overlay

  useEffect(() => {
    if (!granted) return;
    Animated.timing(intro, {
      toValue: 1,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [granted, intro]);

  useEffect(() => {
    if (!active) camera.setValue(0);
  }, [active, camera]);
  const onCameraStarted = useCallback(() => {
    Animated.timing(camera, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [camera]);

  // The ring spins only while it is up.
  useEffect(() => {
    if (stage !== 'verifying') return;
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [stage, spin]);

  // ── Where the code is on screen ────────────────────────────────────────────
  const toViewPoints = useCallback((read: QrRead): Point[] | null => {
    if (!read.corners.length) return null;
    try {
      if (read.space.kind === 'camera') {
        const cam = cameraRef.current;
        return cam ? read.corners.map(p => cam.convertCameraPointToViewPoint(p)) : null;
      }
      // Image pixels → the preview, which fills the view like resizeMode="cover".
      const { width: iw, height: ih } = read.space;
      const { width: vw, height: vh } = viewSize.current;
      if (!iw || !ih || !vw || !vh) return null;
      const s = Math.max(vw / iw, vh / ih);
      const ox = (vw - iw * s) / 2;
      const oy = (vh - ih * s) / 2;
      return read.corners.map(p => ({ x: p.x * s + ox, y: p.y * s + oy }));
    } catch {
      return null;
    }
  }, []);

  // ── Verify the code with the server ────────────────────────────────────────
  const verifyCode = useCallback(
    async (code: string) => {
      setStage('verifying');
      const started = Date.now();
      Animated.sequence([
        Animated.delay(SPINNER_DELAY_MS),
        Animated.timing(verify, { toValue: 1, duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      ]).start();

      let outcome: { data?: Awaited<ReturnType<typeof ratingController.scan>>; error?: RatingError };
      try {
        outcome = { data: await ratingController.scan(code) };
      } catch (err: any) {
        outcome = { error: err instanceof RatingError ? err : new RatingError('unknown', String(err?.message ?? err)) };
      }
      // Never flash the spinner: it reads as a glitch.
      const elapsed = Date.now() - started;
      if (elapsed < MIN_VERIFY_MS) await wait(MIN_VERIFY_MS - elapsed);
      if (!mounted.current) return;

      if (outcome.data) {
        navigation.replace('RateInvoice', { code, preloaded: outcome.data });
        return;
      }
      const error = outcome.error!;
      if (error.reason === 'already_rated') {
        navigation.replace('RateInvoice', {
          code,
          alreadyRated: { rating: error.rating ?? null, message: error.message },
        });
        return;
      }

      setResult(ratingErrorCopy(t, error));
      setStage('result');
      Animated.parallel([
        Animated.timing(verify, { toValue: 0, duration: 160, useNativeDriver: true }),
        Animated.timing(resultAnim, {
          toValue: 1,
          duration: RESULT_MS,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [navigation, resultAnim, t, verify],
  );

  // ── Catching a code ────────────────────────────────────────────────────────
  const busy = useRef(false);
  const lastCode = useRef<string | null>(null);
  const cooldownUntil = useRef(0);

  const onRead = useCallback(
    (read: QrRead) => {
      if (busy.current) return;
      // Just tapped Rescan with the same code still in front of the camera.
      if (read.value === lastCode.current && Date.now() < cooldownUntil.current) return;
      busy.current = true;
      lastCode.current = read.value;

      const { x, y } = framePos.current;
      const points = reduceMotion ? null : toViewPoints(read);
      const caught = points && boundsOf(points, viewSize.current);
      // No usable position: close in on the middle of the viewfinder.
      const rect: Rect = caught ?? {
        left: x + FRAME * 0.22,
        top: y + FRAME * 0.22,
        right: x + FRAME * 0.78,
        bottom: y + FRAME * 0.78,
      };
      const size = Math.max(rect.right - rect.left, rect.bottom - rect.top);
      const scale = reduceMotion
        ? 1
        : Math.min(MAX_SCALE, Math.max(MIN_SCALE, size / FRAME));
      setTarget({ rect: reduceMotion ? { left: x, top: y, right: x + FRAME, bottom: y + FRAME } : rect, scale });

      lock.setValue(0);
      Animated.timing(lock, {
        toValue: 1,
        duration: reduceMotion ? 1 : LOCK_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();

      verifyCode(read.value);
    },
    [lock, reduceMotion, toViewPoints, verifyCode],
  );
  const qrOutput = useQrScannerOutput(onRead);
  const outputs = useMemo(() => [qrOutput], [qrOutput]);

  /** Back to scanning: overlay out, brackets back to the viewfinder. */
  const rescan = useCallback(() => {
    Animated.parallel([
      Animated.timing(resultAnim, { toValue: 0, duration: 220, useNativeDriver: true }),
      Animated.timing(lock, {
        toValue: 0,
        duration: 280,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(() => {
      if (!mounted.current) return;
      setTarget(null);
      setResult(null);
      setStage('scanning');
      cooldownUntil.current = Date.now() + RESCAN_COOLDOWN_MS;
      busy.current = false;
    });
  }, [lock, resultAnim]);

  /** Network-type failures: check the same code again. */
  const retry = useCallback(() => {
    const code = lastCode.current;
    if (!code) return rescan();
    Animated.timing(resultAnim, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => {
      if (!mounted.current) return;
      setResult(null);
      verifyCode(code);
    });
  }, [rescan, resultAnim, verifyCode]);

  const close = () => navigation.goBack();

  // ── Bracket motion ─────────────────────────────────────────────────────────
  /**
   * Translation that puts a bracket's outer corner on the target's corner.
   * Brackets scale about their own centre, which pulls the outer corner in by
   * half of what the scale removes; that is added back here.
   */
  const travel = (pos: CornerPos) => {
    if (!target) return { dx: 0, dy: 0 };
    const { rect, scale } = target;
    const { x, y } = framePos.current;
    const inset = (CORNER / 2) * (1 - scale);
    const left = pos === 'tl' || pos === 'bl';
    const top = pos === 'tl' || pos === 'tr';
    return {
      dx: left ? rect.left - x - inset : rect.right - (x + FRAME) + inset,
      dy: top ? rect.top - y - inset : rect.bottom - (y + FRAME) + inset,
    };
  };
  const bracketScale = lock.interpolate({ inputRange: [0, 1], outputRange: [1, target?.scale ?? 1] });

  const clamp = 'clamp' as const;
  const introStyle = {
    opacity: intro,
    transform: [{ scale: intro.interpolate({ inputRange: [0, 1], outputRange: [1.08, 1] }) }],
  };
  // Light while verifying, dark for a result; the two cross over smoothly.
  const dimOpacity = Animated.add(
    verify.interpolate({ inputRange: [0, 1], outputRange: [0, DIM_VERIFY] }),
    resultAnim.interpolate({ inputRange: [0, 1], outputRange: [0, DIM_RESULT] }),
  ).interpolate({ inputRange: [0, DIM_RESULT], outputRange: [0, DIM_RESULT], extrapolate: clamp });
  const ringStyle = {
    opacity: verify,
    transform: [{ scale: verify.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }],
  };
  const captionOpacity = lock.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: clamp });
  const resultContent = {
    opacity: resultAnim,
    transform: [
      { translateY: resultAnim.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : 16, 0] }) },
      { scale: resultAnim.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 1 : 0.96, 1] }) },
    ],
  };
  const resultButton = {
    opacity: resultAnim,
    transform: [
      { translateY: resultAnim.interpolate({ inputRange: [0, 1], outputRange: [reduceMotion ? 0 : 28, 0] }) },
    ],
  };

  const center = target
    ? {
        x: (target.rect.left + target.rect.right) / 2,
        y: (target.rect.top + target.rect.bottom) / 2,
      }
    : null;

  return (
    <View style={styles.root} onLayout={onRootLayout}>
      {granted && (
        <>
          {active && (
            <Animated.View style={[StyleSheet.absoluteFill, { opacity: camera }]}>
              <Camera
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                device="back"
                isActive
                outputs={outputs}
                resizeMode="cover"
                onStarted={onCameraStarted}
                onError={e => {
                  console.warn('[RateScan] camera error:', e);
                  setCameraError(e?.message ?? String(e));
                }}
              />
            </Animated.View>
          )}

          {/* Viewfinder brackets */}
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.frame} onLayout={onFrameLayout}>
              <Animated.View style={[StyleSheet.absoluteFill, introStyle]}>
                {CORNERS.map(({ pos, box, arms }) => {
                  const { dx, dy } = travel(pos);
                  return (
                    <Animated.View
                      key={pos}
                      style={[
                        styles.corner,
                        box,
                        {
                          transform: [
                            { translateX: lock.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
                            { translateY: lock.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
                            { scale: bracketScale },
                          ],
                        },
                      ]}
                    >
                      <View style={[styles.bracket, arms]} />
                    </Animated.View>
                  );
                })}
              </Animated.View>
            </View>
          </View>

          {/* Caption, low on the screen like the reference's footer. */}
          <Animated.View
            style={[styles.caption, { bottom: insets.bottom + Spacing.xl, opacity: captionOpacity }]}
            pointerEvents="none"
          >
            <AppText style={styles.captionTitle}>{t('Rating.scan_title')}</AppText>
            <AppText style={styles.captionHint}>{t('Rating.scan_hint')}</AppText>
          </Animated.View>

          {/* Dim: light while verifying, dark for a result. */}
          <Animated.View
            style={[StyleSheet.absoluteFill, styles.dim, { opacity: dimOpacity }]}
            pointerEvents="none"
          />

          {/* Spinner on the code. */}
          {center && stage === 'verifying' && (
            <Animated.View
              style={[
                styles.ringWrap,
                { left: center.x - RING / 2, top: center.y - RING / 2 },
                ringStyle,
              ]}
              pointerEvents="none"
              accessible
              accessibilityLabel={t('Rating.checking')}
            >
              <VerifyRing spin={spin} />
            </Animated.View>
          )}

          {/* Result: reason + Rescan / Try again. */}
          {result && (
            <View style={StyleSheet.absoluteFill} pointerEvents={stage === 'result' ? 'auto' : 'none'}>
              <Animated.View style={[styles.resultBody, resultContent]}>
                <View style={styles.resultIcon}>
                  <Ionicons name={result.icon as any} size={46} color={Colors.white} />
                  <View style={styles.resultBadge}>
                    <Ionicons name="close" size={18} color={Colors.white} />
                  </View>
                </View>
                <AppText style={styles.resultTitle}>{result.title}</AppText>
                <AppText style={styles.resultText}>{result.body}</AppText>
              </Animated.View>

              <Animated.View
                style={[styles.resultFooter, { paddingBottom: insets.bottom + Spacing.md }, resultButton]}
              >
                <TouchableOpacity
                  style={styles.resultBtn}
                  activeOpacity={0.85}
                  onPress={result.retry ? retry : rescan}
                  accessibilityRole="button"
                >
                  <AppText style={styles.resultBtnText}>
                    {result.retry ? t('TryAgain') : t('Rating.scan_again')}
                  </AppText>
                </TouchableOpacity>
              </Animated.View>
            </View>
          )}

          {cameraError && (
            <View style={styles.errorBox}>
              <AppText style={styles.resultTitle}>{t('Rating.camera_error')}</AppText>
              <TouchableOpacity
                style={styles.retryBtn}
                activeOpacity={0.85}
                onPress={() => setCameraError(null)}
              >
                <AppText style={styles.retryText}>{t('TryAgain')}</AppText>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}

      {!granted && (
        <PermissionGate
          state={permission.state as Exclude<typeof permission.state, 'granted'>}
          onAllow={permission.request}
          onClose={close}
          copy={{
            title: t('Rating.camera_title'),
            body: t('Rating.camera_body'),
            deniedTitle: t('TryOn.camera_denied_title'),
            deniedBody: t('Rating.camera_denied_body'),
          }}
        />
      )}

      <TouchableOpacity
        style={[styles.closeBtn, { top: insets.top + Spacing.sm }]}
        onPress={close}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={t('TryOn.photo_discard')}
      >
        <Ionicons name="close" size={24} color={Colors.white} />
      </TouchableOpacity>
    </View>
  );
};

export default RateScanScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0d0d0f' },

  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 80, // viewfinder a little above centre, as in the reference
  },
  frame: { width: FRAME, height: FRAME },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
  },
  bracket: {
    ...StyleSheet.absoluteFillObject,
    borderColor: Colors.white,
    // Keeps white brackets readable over a white receipt (iOS).
    shadowColor: '#000',
    shadowOpacity: 0.28,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },

  caption: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    alignItems: 'center',
  },
  captionTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    color: Colors.white,
    textAlign: 'center',
    marginBottom: 2,
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 4,
  },
  captionHint: {
    fontSize: FontSize.sm,
    lineHeight: 19,
    color: 'rgba(255,255,255,0.88)',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 4,
  },

  dim: { backgroundColor: '#000' },

  ringWrap: { position: 'absolute', width: RING, height: RING },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringCenter: {
    width: RING - 20,
    height: RING - 20,
    borderRadius: (RING - 20) / 2,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringLogo: { width: RING - 36, height: RING - 36 },

  resultBody: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: 60,
  },
  resultIcon: {
    width: 104,
    height: 104,
    borderRadius: 52,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.lg,
  },
  resultBadge: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.error,
    borderWidth: 3,
    borderColor: '#1a1a1c',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: {
    fontSize: FontSize.lg,
    fontWeight: '800',
    color: Colors.white,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  resultText: {
    fontSize: FontSize.sm,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
  resultFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: Spacing.md,
  },
  resultBtn: {
    height: 54,
    borderRadius: 14,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultBtnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.white },

  errorBox: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.xl,
    backgroundColor: '#0d0d0f',
  },
  retryBtn: {
    paddingHorizontal: Spacing.xl,
    height: 48,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.black },
  closeBtn: {
    position: 'absolute',
    left: Spacing.md,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
