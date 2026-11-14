import React, { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@react-native-vector-icons/ionicons';
import { useNavigation } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { useTranslation } from 'react-i18next';

import { selectIsAuthenticated } from '../store/slices/authSlice';
import { useHistory } from '../hook/useHistory';
import { Colors, FontSize, Spacing, BorderRadius, Shadow, Layout } from '../theme';
import { useBlockScreenCapture } from '../hook/useBlockScreenCapture';
import { formatEye } from '../types/history';
import { eventColors } from '../utils/invoiceEvent';
import type { Invoice, Refraction } from '../types/history';
import AppText from '../components/AppText';
import CurrentPrescriptionCard from '../components/ui/Profile/CurrentPrescriptionCard';
import HistorySkeleton from '../components/ui/Loading/HistoryLoadingScreen';
import { formatPrice } from '../utils/formatPrice';
import { useStartRating } from '../features/rating/useStartRating';

type Segment = 'refractions' | 'invoices';

/** Clearance for the custom tab bar, which floats over the list. */
const TAB_BAR_HEIGHT = 64;

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatDate(iso: string | null, locale: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso; // Show whatever the API sent.
  return d.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatMoney(value: number | null, currency: string): string | null {
  if (value === null) return null;
  return formatPrice(value, { currency, decimals: 2 });
}

/** Maps a free-text status onto the palette's semantic colours. */
// ─── Rows ────────────────────────────────────────────────────────────────────

const RefractionCard: React.FC<{ item: Refraction; locale: string }> = ({
  item,
  locale,
}) => {
  const { t } = useTranslation();
  const date = formatDate(item.date, locale);

  // "ADD +2.00 · PD 62 · Toul Kork" — only the parts that exist. The receipts
  // carry no axis and no doctor, so neither is shown; visual acuity sits under
  // its own eye instead, and the seller becomes the card's title.
  const meta = [
    item.add ? `${t('Add')} ${item.add}` : null,
    item.pd ? `${t('Pd')} ${item.pd}` : null,
    item.branch,
  ]
    .filter(Boolean)
    .join('  ·  ');

  // The card falls back to a placeholder date of its own, so only turn the
  // date on when this row actually carries one.
  return (
    <View style={styles.cardSpacer}>
      <CurrentPrescriptionCard
        title={item.seller ?? t('EyeExam')}
        rightLabel={t('RightEye')}
        leftLabel={t('LeftEye')}
        fullWidthEyes
        rightEye={formatEye(item.right)}
        leftEye={formatEye(item.left)}
        rightSub={item.right.va ? `${t('Va')} ${item.right.va}` : undefined}
        leftSub={item.left.va ? `${t('Va')} ${item.left.va}` : undefined}
        updatedAt={date ?? undefined}
        showDate={!!date}
        meta={meta || undefined}
        note={item.isEmpty ? t('NoReadingRecorded') : item.note ?? undefined}
      />
    </View>
  );
};

const InvoiceCard: React.FC<{
  item: Invoice;
  locale: string;
  onPress: () => void;
}> = ({ item, locale, onPress }) => {
  const { t } = useTranslation();
  const date = formatDate(item.date, locale);
  const total = formatMoney(item.total, item.currency);
  const badge = eventColors(item.event);

  // Two lines of the receipt is enough for a list row; the rest is on the
  // detail screen, which the chevron leads to.
  const preview = item.items.slice(0, 2);
  const hidden = item.items.length - preview.length;

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <View style={styles.cardHeader}>
        <View style={styles.iconCircle}>
          <Ionicons name="receipt-outline" size={18} color={Colors.primary} />
        </View>

        <View style={styles.cardHeaderText}>
          <AppText style={styles.cardTitle} numberOfLines={1}>
            {item.number ? `#${item.number}` : t('Invoice')}
          </AppText>
          {date && <AppText style={styles.cardSubtitle}>{date}</AppText>}
        </View>

        {!!item.event && (
          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <AppText style={[styles.badgeText, { color: badge.fg }]}>
              {t(item.event)}
            </AppText>
          </View>
        )}
      </View>

      {preview.map(line => (
        <View key={line.id} style={styles.lineRow}>
          <AppText style={styles.lineName} numberOfLines={1}>
            {line.quantity ? `${line.quantity} × ${line.name}` : line.name}
          </AppText>
          {line.total !== null && (
            <AppText style={styles.lineTotal}>
              {formatMoney(line.total, item.currency)}
            </AppText>
          )}
        </View>
      ))}

      {hidden > 0 && (
        <AppText style={styles.moreItems}>
          {t('PlusMoreItems', { count: hidden })}
        </AppText>
      )}

      {total && (
        <View style={styles.totalRow}>
          <AppText style={styles.totalLabel}>{t('Total')}</AppText>
          <AppText style={styles.totalValue}>{total}</AppText>
        </View>
      )}

      <View style={styles.cardFooter}>
        <AppText style={styles.footNote} numberOfLines={1}>
          {[item.branch, item.paymentMethod].filter(Boolean).join('  ·  ')}
        </AppText>

        <View style={styles.viewDetails}>
          <AppText style={styles.viewDetailsText}>{t('ViewDetails')}</AppText>
          <Ionicons name="chevron-forward" size={14} color={Colors.primary} />
        </View>
      </View>
    </TouchableOpacity>
  );
};

// ─── Screen ──────────────────────────────────────────────────────────────────

const HistoryScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const isAuthenticated = useSelector(selectIsAuthenticated);

  const [segment, setSegment] = useState<Segment>('refractions');
  // Invoice totals are priced; the Refractions tab is not.
  useBlockScreenCapture(isAuthenticated && segment === 'invoices');
  const { history, isLoading, isRefreshing, error, refetch } =
    useHistory(isAuthenticated);
  const startRating = useStartRating();

  const locale = i18n.language === 'km' ? 'km-KH' : 'en-GB';

  const data = useMemo(
    () =>
      segment === 'refractions'
        ? history?.refractions ?? []
        : history?.invoices ?? [],
    [history, segment],
  );

  const header = (
    <View style={styles.headerBlock}>
      <AppText style={styles.screenTitle}>{t('History')}</AppText>
      <AppText style={styles.screenSubtitle}>{t('HistorySubtitle')}</AppText>

      <View style={styles.segmentBar}>
        {(['refractions', 'invoices'] as Segment[]).map(key => {
          const active = segment === key;
          const count =
            key === 'refractions'
              ? history?.refractions.length ?? 0
              : history?.invoices.length ?? 0;

          return (
            <TouchableOpacity
              key={key}
              style={[styles.segment, active && styles.segmentActive]}
              onPress={() => setSegment(key)}
              activeOpacity={0.8}
            >
              <AppText
                style={[
                  styles.segmentText,
                  active
                    ? styles.segmentTextActive
                    : styles.segmentTextInactive,
                ]}
              >
                {key === 'refractions' ? t('Refractions') : t('Invoices')}
                {count > 0 ? ` (${count})` : ''}
              </AppText>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Rate a purchase from the QR on its receipt. */}
      {isAuthenticated && segment === 'invoices' && (
        <TouchableOpacity
          style={styles.rateBanner}
          onPress={startRating}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <View style={styles.rateBannerIcon}>
            <Ionicons name="qr-code-outline" size={22} color={Colors.white} />
          </View>
          <View style={styles.rateBannerTextWrap}>
            <AppText style={styles.rateBannerTitle}>
              {t('Rating.entry_title')}
            </AppText>
            <AppText style={styles.rateBannerSubtitle}>
              {t('Rating.entry_subtitle')}
            </AppText>
          </View>
          <Ionicons name="chevron-forward" size={20} color={Colors.gray400} />
        </TouchableOpacity>
      )}
    </View>
  );

  // Signed out — the endpoint needs a token, so ask before spinning.
  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}
        <View style={styles.centerState}>
          <View style={styles.stateIcon}>
            <Ionicons
              name="lock-closed-outline"
              size={26}
              color={Colors.gray500}
            />
          </View>
          <AppText style={styles.stateTitle}>{t('SignInToSeeHistory')}</AppText>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => navigation.navigate('Login')}
            activeOpacity={0.85}
          >
            <AppText style={styles.primaryBtnText}>{t('Login')}</AppText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}
        <HistorySkeleton />
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        {header}
        <View style={styles.centerState}>
          <View style={styles.stateIcon}>
            <Ionicons
              name="alert-circle-outline"
              size={26}
              color={Colors.error}
            />
          </View>
          <AppText style={styles.stateTitle}>
            {t('CouldNotLoadHistory')}
          </AppText>
          <AppText style={styles.stateText}>{error}</AppText>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={refetch}
            activeOpacity={0.85}
          >
            <AppText style={styles.primaryBtnText}>{t('TryAgain')}</AppText>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <FlatList
        data={data as (Refraction | Invoice)[]}
        keyExtractor={item => item.id}
        ListHeaderComponent={header}
        renderItem={({ item }) =>
          segment === 'refractions' ? (
            <RefractionCard item={item as Refraction} locale={locale} />
          ) : (
            <InvoiceCard
              item={item as Invoice}
              locale={locale}
              onPress={() =>
                navigation.navigate('InvoiceDetail', {
                  invoice: item as Invoice,
                })
              }
            />
          )
        }
        contentContainerStyle={[
          styles.listContent,
          data.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={
          <View style={styles.centerState}>
            <View style={styles.stateIcon}>
              <Ionicons
                name={
                  segment === 'refractions' ? 'eye-outline' : 'receipt-outline'
                }
                size={26}
                color={Colors.gray500}
              />
            </View>
            <AppText style={styles.stateTitle}>
              {segment === 'refractions'
                ? t('NoRefractionsYet')
                : t('NoInvoicesYet')}
            </AppText>
            <AppText style={styles.stateText}>
              {segment === 'refractions'
                ? t('NoRefractionsHint')
                : t('NoInvoicesHint')}
            </AppText>
          </View>
        }
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={refetch}
            tintColor={Colors.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      />
    </SafeAreaView>
  );
};

export default HistoryScreen;

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Colors.background },

  headerBlock: {
    ...Layout.readable,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.md,
  },
  screenTitle: {
    fontSize: FontSize.xxl,
    fontWeight: '800',
    color: Colors.black,
    letterSpacing: -0.4,
  },
  screenSubtitle: {
    fontSize: FontSize.sm,
    color: Colors.gray500,
    marginTop: 2,
    marginBottom: Spacing.md,
  },

  rateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm + 4,
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: BorderRadius.lg,
    backgroundColor: Colors.white,
    ...Shadow.sm,
  },
  rateBannerIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rateBannerTextWrap: { flex: 1 },
  rateBannerTitle: {
    fontSize: FontSize.md,
    fontWeight: '800',
    color: Colors.black,
  },
  rateBannerSubtitle: {
    marginTop: 2,
    fontSize: FontSize.xs,
    lineHeight: 17,
    color: Colors.gray500,
  },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: Colors.gray100,
    borderRadius: BorderRadius.full,
    padding: 4,
  },
  segment: {
    flex: 1,
    borderRadius: BorderRadius.full,
    paddingVertical: 10,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: Colors.white,
    ...Shadow.sm,
  },
  segmentText: { fontSize: FontSize.sm, fontWeight: '700' },
  segmentTextActive: { color: Colors.black },
  segmentTextInactive: { color: Colors.gray500 },

  listContent: {
    ...Layout.readable,
    paddingHorizontal: Spacing.md,
    paddingBottom: TAB_BAR_HEIGHT + Spacing.xl,
  },
  listContentEmpty: { flexGrow: 1 },

  cardSpacer: { marginBottom: Spacing.md },

  card: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    ...Shadow.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardHeaderText: { flex: 1 },
  cardTitle: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.black,
  },
  cardSubtitle: {
    fontSize: FontSize.xs,
    color: Colors.gray500,
    marginTop: 1,
  },

  badge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  badgeText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    textTransform: 'capitalize',
  },

  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  footNote: {
    flex: 1,
    fontSize: FontSize.xs,
    color: Colors.gray400,
  },
  viewDetails: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  viewDetailsText: {
    fontSize: FontSize.xs,
    fontWeight: '700',
    color: Colors.primary,
  },
  moreItems: {
    fontSize: FontSize.xs,
    color: Colors.gray400,
    paddingVertical: 2,
  },

  lineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: 5,
  },
  lineName: { flex: 1, fontSize: FontSize.sm, color: Colors.gray700 },
  lineTotal: {
    fontSize: FontSize.sm,
    color: Colors.gray700,
    fontWeight: '600',
  },

  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: Colors.divider,
    marginTop: Spacing.sm,
    paddingTop: Spacing.sm,
  },
  totalLabel: {
    fontSize: FontSize.sm,
    color: Colors.gray500,
    fontWeight: '600',
  },
  totalValue: {
    fontSize: FontSize.lg,
    color: Colors.black,
    fontWeight: '800',
  },

  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    paddingBottom: TAB_BAR_HEIGHT,
    gap: Spacing.sm,
  },
  stateIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: Colors.gray100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  stateTitle: {
    fontSize: FontSize.lg,
    fontWeight: '700',
    color: Colors.black,
    textAlign: 'center',
  },
  stateText: {
    fontSize: FontSize.sm,
    color: Colors.gray500,
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: BorderRadius.full,
    paddingVertical: 13,
    paddingHorizontal: Spacing.xl,
    marginTop: Spacing.sm,
  },
  primaryBtnText: {
    fontSize: FontSize.md,
    fontWeight: '700',
    color: Colors.white,
  },
});
