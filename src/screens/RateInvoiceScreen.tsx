import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@react-native-vector-icons/ionicons';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useDispatch } from 'react-redux';

import AppText from '../components/AppText';
import { BorderRadius, Colors, FontSize, Layout, Shadow, Spacing } from '../theme';
import type { RootStackParamList } from '../types/navigation';
import { RATING_COMMENT_MAX } from '../types/rating';
import type {
  Rating,
  RatingInvoice,
  RatingScanResponse,
  SubmitRatingResponse,
} from '../types/rating';
import { RatingError, ratingController } from '../controller/ratingController';
import { updateUser } from '../store/slices/authSlice';
import type { AppDispatch } from '../store';
import { formatPrice } from '../utils/formatPrice';
import { useBlockScreenCapture } from '../hook/useBlockScreenCapture';
import { posthog } from '../config/posthog';
import { ratingErrorCopy } from '../features/rating/ratingErrorCopy';

type Nav = NativeStackNavigationProp<RootStackParamList>;

type Phase =
  | { kind: 'loading' }
  | { kind: 'form'; data: RatingScanResponse }
  | { kind: 'error'; error: RatingError }
  | { kind: 'rated'; rating: Rating | null; message: string }
  | { kind: 'done'; result: SubmitRatingResponse };

const STAR_COLOR = '#F5A623';

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** "2026-10-27 14:30:15" (shop time) or ISO → a readable date. */
function formatDate(value: string | null | undefined, locale: string): string {
  if (!value) return '';
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** Options come from the server; unknown ones still get a readable label. */
function optionLabel(t: TFunction, group: 'price' | 'heard', value: string): string {
  const fallback = value.replace(/[_-]+/g, ' ').replace(/^\w/, c => c.toUpperCase());
  return t(`Rating.${group}_${value}`, { defaultValue: fallback });
}

// ─── Small pieces ────────────────────────────────────────────────────────────

const Stars: React.FC<{
  value: number;
  onChange?: (v: number) => void;
  size?: number;
}> = ({ value, onChange, size = 40 }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.starsRow} accessibilityRole={onChange ? 'adjustable' : undefined}>
      {[1, 2, 3, 4, 5].map(n => {
        const icon = (
          <Ionicons
            name={n <= value ? 'star' : 'star-outline'}
            size={size}
            color={n <= value ? STAR_COLOR : Colors.gray300}
          />
        );
        return onChange ? (
          <TouchableOpacity
            key={n}
            onPress={() => onChange(n)}
            activeOpacity={0.7}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={t('Rating.star_a11y', { count: n })}
            accessibilityState={{ selected: n === value }}
          >
            {icon}
          </TouchableOpacity>
        ) : (
          <View key={n}>{icon}</View>
        );
      })}
    </View>
  );
};

const Chips: React.FC<{
  options: string[];
  value: string | null;
  onChange: (v: string | null) => void;
  label: (v: string) => string;
}> = ({ options, value, onChange, label }) => (
  <View style={styles.chips}>
    {options.map(option => {
      const selected = option === value;
      return (
        <TouchableOpacity
          key={option}
          style={[styles.chip, selected && styles.chipSelected]}
          // Tapping the selected one again clears it — these are optional.
          onPress={() => onChange(selected ? null : option)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ selected }}
        >
          <AppText style={[styles.chipText, selected && styles.chipTextSelected]}>
            {label(option)}
          </AppText>
        </TouchableOpacity>
      );
    })}
  </View>
);

type QuestionProps = React.PropsWithChildren<{
  title: string;
  optional?: boolean;
  error?: string;
}>;

const Question = ({ title, optional, error, children }: QuestionProps) => {
  const { t } = useTranslation();
  return (
    <View style={styles.question}>
      <AppText style={styles.questionTitle}>
        {title}
        {optional ? (
          <AppText style={styles.optional}>{`  ${t('Rating.optional')}`}</AppText>
        ) : (
          <AppText style={styles.required}> *</AppText>
        )}
      </AppText>
      {children}
      {!!error && <AppText style={styles.fieldError}>{error}</AppText>}
    </View>
  );
};

const InvoiceCard: React.FC<{ invoice: RatingInvoice; locale: string }> = ({
  invoice,
  locale,
}) => {
  const { t } = useTranslation();
  const total =
    invoice.grand_total_usd === null || invoice.grand_total_usd === undefined
      ? null
      : formatPrice(invoice.grand_total_usd, { decimals: 2 });

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.cardIcon}>
          <Ionicons name="receipt-outline" size={20} color={Colors.primary} />
        </View>
        <View style={styles.flex}>
          <AppText style={styles.cardTitle} numberOfLines={1}>
            {invoice.branch || 'M Optic'}
          </AppText>
          <AppText style={styles.cardMeta} numberOfLines={1}>
            {formatDate(invoice.date, locale)} · #{invoice.reference}
          </AppText>
        </View>
        {!!total && <AppText style={styles.cardTotal}>{total}</AppText>}
      </View>

      {invoice.items?.length > 0 && (
        <View style={styles.items}>
          {invoice.items.map((item, i) => (
            <View key={`${item.name}-${i}`} style={styles.itemRow}>
              <AppText style={styles.itemName} numberOfLines={1}>
                {item.name}
              </AppText>
              <AppText style={styles.itemQty}>×{item.quantity}</AppText>
            </View>
          ))}
        </View>
      )}

      {!!invoice.salesperson && (
        <AppText style={styles.cardMeta}>
          {t('Rating.served_by', { name: invoice.salesperson })}
        </AppText>
      )}
    </View>
  );
};

/** Read-only view of a rating already given (409 `already_rated`). */
const RatingSummary: React.FC<{ rating: Rating; locale: string }> = ({ rating, locale }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.card}>
      <Stars value={rating.rating} size={28} />
      {!!rating.price_opinion && (
        <AppText style={styles.summaryLine}>
          {t('Rating.summary_price')}: {optionLabel(t, 'price', rating.price_opinion)}
        </AppText>
      )}
      {!!rating.heard_from && (
        <AppText style={styles.summaryLine}>
          {t('Rating.summary_heard')}: {optionLabel(t, 'heard', rating.heard_from)}
        </AppText>
      )}
      {!!rating.comment && <AppText style={styles.summaryComment}>“{rating.comment}”</AppText>}
      {!!rating.created_at && (
        <AppText style={styles.cardMeta}>
          {[rating.branch, formatDate(rating.created_at, locale)].filter(Boolean).join(' · ')}
        </AppText>
      )}
    </View>
  );
};

// ─── Screen ──────────────────────────────────────────────────────────────────

/**
 * Rate a purchase: check the scanned code, show the invoice and the form,
 * submit, thank. Reached from the scanner and from `moptic://rate?code=…`.
 */
const RateInvoiceScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<RootStackParamList, 'RateInvoice'>>();
  const { code, preloaded, alreadyRated } = route.params;
  const { t, i18n } = useTranslation();
  const dispatch = useDispatch<AppDispatch>();
  const locale = i18n.language === 'km' ? 'km-KH' : 'en-GB';

  // The scanner has usually checked the code already; start from its answer.
  const [phase, setPhase] = useState<Phase>(() =>
    preloaded
      ? { kind: 'form', data: preloaded }
      : alreadyRated
      ? { kind: 'rated', rating: alreadyRated.rating, message: alreadyRated.message }
      : { kind: 'loading' },
  );
  const startedWithAnswer = useRef(!!(preloaded || alreadyRated));

  // Form
  const [stars, setStars] = useState(0);
  const [priceOpinion, setPriceOpinion] = useState<string | null>(null);
  const [heardFrom, setHeardFrom] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // The invoice card shows the amount paid.
  useBlockScreenCapture(phase.kind === 'form');

  const toErrorPhase = useCallback(
    (err: RatingError): Phase =>
      err.reason === 'already_rated'
        ? { kind: 'rated', rating: err.rating ?? null, message: err.message }
        : { kind: 'error', error: err },
    [],
  );

  const load = useCallback(async () => {
    setPhase({ kind: 'loading' });
    try {
      const data = await ratingController.scan(code);
      setPhase({ kind: 'form', data });
    } catch (err: any) {
      const e = err instanceof RatingError ? err : new RatingError('unknown', String(err?.message ?? err));
      posthog?.capture('invoice_rating_scan_failed', { reason: e.reason });
      setPhase(toErrorPhase(e));
    }
  }, [code, toErrorPhase]);

  useEffect(() => {
    if (startedWithAnswer.current) return;
    load();
  }, [load]);

  const close = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate('Main');
  }, [navigation]);

  const submit = useCallback(async () => {
    if (!stars || submitting) return;
    setSubmitting(true);
    setFieldErrors({});
    setSubmitError(null);
    try {
      const trimmed = comment.trim();
      const result = await ratingController.submit({
        code,
        rating: stars,
        ...(priceOpinion ? { price_opinion: priceOpinion } : {}),
        ...(heardFrom ? { heard_from: heardFrom } : {}),
        ...(trimmed ? { comment: trimmed } : {}),
      });
      // New balance straight onto the profile, no refetch needed.
      if (typeof result.loyalty_points === 'number') {
        dispatch(updateUser({ loyaltyPoints: result.loyalty_points }));
      }
      posthog?.capture('invoice_rated', {
        rating: stars,
        points_awarded: result.points_awarded ?? 0,
      });
      setPhase({ kind: 'done', result });
    } catch (err: any) {
      const e = err instanceof RatingError ? err : new RatingError('unknown', String(err?.message ?? err));
      if (e.reason === 'validation') {
        const flat: Record<string, string> = {};
        Object.entries(e.fieldErrors ?? {}).forEach(([k, v]) => {
          if (v?.[0]) flat[k] = String(v[0]);
        });
        setFieldErrors(flat);
        if (!Object.keys(flat).length) setSubmitError(e.message);
      } else if (e.reason === 'rate_limited') {
        setSubmitError(t('Rating.err_rate_limited'));
      } else if (e.reason === 'network') {
        setSubmitError(t('Rating.err_network'));
      } else if (e.reason === 'unknown') {
        setSubmitError(e.message);
      } else {
        posthog?.capture('invoice_rating_submit_failed', { reason: e.reason });
        setPhase(toErrorPhase(e));
      }
    } finally {
      setSubmitting(false);
    }
  }, [code, comment, dispatch, heardFrom, priceOpinion, stars, submitting, t, toErrorPhase]);

  // ── Header ─────────────────────────────────────────────────────────────────
  const header = (
    <View style={styles.header}>
      <TouchableOpacity style={styles.headerButton} onPress={close} activeOpacity={0.85}>
        <Ionicons name="chevron-back" size={24} color={Colors.black} />
      </TouchableOpacity>
      <AppText style={styles.headerTitle} numberOfLines={1}>
        {t('Rating.title')}
      </AppText>
    </View>
  );

  // ── Loading ────────────────────────────────────────────────────────────────
  if (phase.kind === 'loading') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}
        <View style={styles.center}>
          <ActivityIndicator color={Colors.primary} size="large" />
          <AppText style={styles.centerBody}>{t('Rating.checking')}</AppText>
        </View>
      </SafeAreaView>
    );
  }

  // ── Error ──────────────────────────────────────────────────────────────────
  if (phase.kind === 'error') {
    const copy = ratingErrorCopy(t, phase.error);
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}
        <View style={styles.center}>
          <View style={styles.stateIcon}>
            <Ionicons name={copy.icon as any} size={30} color={Colors.primary} />
          </View>
          <AppText style={styles.centerTitle}>{copy.title}</AppText>
          <AppText style={styles.centerBody}>{copy.body}</AppText>
          {copy.scanAgain && (
            <TouchableOpacity
              style={styles.primaryBtn}
              activeOpacity={0.85}
              onPress={() => navigation.replace('RateScan')}
            >
              <AppText style={styles.primaryBtnText}>{t('Rating.scan_again')}</AppText>
            </TouchableOpacity>
          )}
          {copy.retry && (
            <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.85} onPress={load}>
              <AppText style={styles.primaryBtnText}>{t('TryAgain')}</AppText>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.secondaryBtn} activeOpacity={0.7} onPress={close}>
            <AppText style={styles.secondaryBtnText}>{t('Rating.close')}</AppText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Already rated ──────────────────────────────────────────────────────────
  if (phase.kind === 'rated') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.centerBlock}>
            <View style={[styles.stateIcon, styles.stateIconSuccess]}>
              <Ionicons name="checkmark-done" size={30} color={Colors.success} />
            </View>
            <AppText style={styles.centerTitle}>{t('Rating.already_title')}</AppText>
            <AppText style={styles.centerBody}>{t('Rating.already_body')}</AppText>
          </View>
          {phase.rating && <RatingSummary rating={phase.rating} locale={locale} />}
          <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.85} onPress={close}>
            <AppText style={styles.primaryBtnText}>{t('Rating.done')}</AppText>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── Thank you ──────────────────────────────────────────────────────────────
  if (phase.kind === 'done') {
    const { result } = phase;
    const points = result.points_awarded ?? 0;
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <View style={[styles.stateIcon, styles.stateIconLarge, styles.stateIconSuccess]}>
            <Ionicons name="heart" size={40} color={Colors.success} />
          </View>
          <AppText style={styles.centerTitle}>{t('Rating.thanks_title')}</AppText>
          <AppText style={styles.centerBody}>{t('Rating.thanks_body')}</AppText>
          {points > 0 && (
            <View style={styles.pointsPill}>
              <Ionicons name="gift" size={16} color={Colors.primaryDark} />
              <AppText style={styles.pointsPillText}>
                {t('Rating.points_earned', { points })}
              </AppText>
            </View>
          )}
          {points > 0 && typeof result.loyalty_points === 'number' && (
            <AppText style={styles.balance}>
              {t('Rating.points_balance', { points: result.loyalty_points })}
            </AppText>
          )}
          <TouchableOpacity style={styles.primaryBtn} activeOpacity={0.85} onPress={close}>
            <AppText style={styles.primaryBtnText}>{t('Rating.done')}</AppText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Form ───────────────────────────────────────────────────────────────────
  const { data } = phase;
  const rewardPoints = data.reward_points ?? 0;
  const commentError = fieldErrors.comment;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      {header}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <InvoiceCard invoice={data.invoice} locale={locale} />

          {rewardPoints > 0 && (
            <View style={styles.rewardBanner}>
              <Ionicons name="gift-outline" size={20} color={Colors.primaryDark} />
              <AppText style={styles.rewardText}>
                {t('Rating.reward_hint', { points: rewardPoints })}
              </AppText>
            </View>
          )}

          <Question title={t('Rating.q_service')} error={fieldErrors.rating}>
            <Stars value={stars} onChange={setStars} />
            <AppText style={styles.starLabel}>
              {stars ? t(`Rating.star_${stars}`) : t('Rating.tap_to_rate')}
            </AppText>
          </Question>

          {data.options?.price_opinions?.length > 0 && (
            <Question title={t('Rating.q_price')} optional error={fieldErrors.price_opinion}>
              <Chips
                options={data.options.price_opinions}
                value={priceOpinion}
                onChange={setPriceOpinion}
                label={v => optionLabel(t, 'price', v)}
              />
            </Question>
          )}

          {data.options?.heard_from?.length > 0 && (
            <Question title={t('Rating.q_heard')} optional error={fieldErrors.heard_from}>
              <Chips
                options={data.options.heard_from}
                value={heardFrom}
                onChange={setHeardFrom}
                label={v => optionLabel(t, 'heard', v)}
              />
            </Question>
          )}

          <Question title={t('Rating.q_comment')} optional error={commentError}>
            <TextInput
              style={[styles.comment, !!commentError && styles.commentError]}
              value={comment}
              onChangeText={setComment}
              placeholder={t('Rating.comment_placeholder')}
              placeholderTextColor={Colors.gray400}
              multiline
              maxLength={RATING_COMMENT_MAX}
              textAlignVertical="top"
            />
            <AppText style={styles.counter}>
              {comment.length}/{RATING_COMMENT_MAX}
            </AppText>
          </Question>

          {!!submitError && <AppText style={styles.submitError}>{submitError}</AppText>}

          <TouchableOpacity
            style={[styles.primaryBtn, styles.submitBtn, (!stars || submitting) && styles.btnDisabled]}
            activeOpacity={0.85}
            onPress={submit}
            disabled={!stars || submitting}
          >
            {submitting ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <AppText style={styles.primaryBtnText}>{t('Rating.submit')}</AppText>
            )}
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default RateInvoiceScreen;

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },

  header: {
    ...Layout.readable,
    minHeight: 60,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { flex: 1, fontSize: FontSize.lg, fontWeight: '800', color: Colors.black },

  content: {
    ...Layout.readable,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xxl,
    gap: Spacing.md,
  },

  // States
  center: {
    ...Layout.form,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  centerBlock: { alignItems: 'center', gap: Spacing.sm, paddingTop: Spacing.lg },
  stateIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  stateIconLarge: { width: 88, height: 88, borderRadius: 44 },
  stateIconSuccess: { backgroundColor: Colors.successLight },
  centerTitle: {
    fontSize: FontSize.xl,
    fontWeight: '800',
    color: Colors.black,
    textAlign: 'center',
  },
  centerBody: {
    fontSize: FontSize.md,
    lineHeight: 22,
    color: Colors.gray600,
    textAlign: 'center',
  },

  // Cards
  card: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
    ...Shadow.sm,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  cardIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: FontSize.md, fontWeight: '800', color: Colors.black },
  cardMeta: { fontSize: FontSize.xs, color: Colors.gray500 },
  cardTotal: { fontSize: FontSize.lg, fontWeight: '800', color: Colors.black },
  items: {
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
    paddingTop: Spacing.sm,
    gap: 4,
  },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  itemName: { flex: 1, fontSize: FontSize.sm, color: Colors.gray700 },
  itemQty: { fontSize: FontSize.sm, fontWeight: '700', color: Colors.gray500 },

  rewardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.primaryLight,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  rewardText: { flex: 1, fontSize: FontSize.sm, fontWeight: '700', color: Colors.primaryDark },

  // Questions
  question: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  questionTitle: { fontSize: FontSize.md, fontWeight: '700', color: Colors.black, lineHeight: 24 },
  optional: { fontSize: FontSize.xs, fontWeight: '500', color: Colors.gray400 },
  required: { color: Colors.error },
  fieldError: { fontSize: FontSize.xs, color: Colors.error },

  starsRow: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.sm },
  starLabel: { textAlign: 'center', fontSize: FontSize.sm, color: Colors.gray500, fontWeight: '600' },

  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderWidth: 1.5,
    borderColor: Colors.gray200,
    backgroundColor: Colors.white,
  },
  chipSelected: { borderColor: Colors.primary, backgroundColor: Colors.primaryLight },
  chipText: { fontSize: FontSize.sm, fontWeight: '600', color: Colors.gray600 },
  chipTextSelected: { color: Colors.primaryDark },

  comment: {
    minHeight: 100,
    borderWidth: 1.5,
    borderColor: Colors.gray200,
    borderRadius: BorderRadius.md,
    padding: Spacing.sm + 4,
    fontSize: FontSize.md,
    color: Colors.black,
  },
  commentError: { borderColor: Colors.error },
  counter: { alignSelf: 'flex-end', fontSize: FontSize.xs, color: Colors.gray400 },

  submitError: { fontSize: FontSize.sm, color: Colors.error, textAlign: 'center' },

  // Summary (already rated)
  summaryLine: { fontSize: FontSize.sm, color: Colors.gray700 },
  summaryComment: { fontSize: FontSize.sm, fontStyle: 'italic', color: Colors.gray600 },

  // Thank you
  pointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryLight,
  },
  pointsPillText: { fontSize: FontSize.md, fontWeight: '800', color: Colors.primaryDark },
  balance: { fontSize: FontSize.sm, color: Colors.gray500 },

  // Buttons
  primaryBtn: {
    alignSelf: 'stretch',
    marginTop: Spacing.md,
    height: 52,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtn: { marginTop: Spacing.sm },
  btnDisabled: { opacity: 0.5 },
  primaryBtnText: { fontSize: FontSize.md, fontWeight: '700', color: Colors.white },
  secondaryBtn: { paddingVertical: Spacing.sm + 4, paddingHorizontal: Spacing.lg },
  secondaryBtnText: { fontSize: FontSize.md, fontWeight: '600', color: Colors.gray600 },
});
