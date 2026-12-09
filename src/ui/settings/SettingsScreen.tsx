/**
 * The Settings sheet (spec 0014 AC-2 to AC-5): the title with a close button, then the Sound
 * group (three neon toggles over `settingsStore`), the Help group (How to play), the Privacy
 * group (spec 0017 AC-4: the analytics and crash report switches, and the analytics ID; spec 0018
 * AC-12: Ad privacy choices when Google requires it), the Purchases group (spec 0018 AC-7) and the About
 * group (the legal rows once #19 sets their URLs, AC-6, and the version line, AC-7). Each
 * toggle writes its pref first, then plays the `tap` cue, so turning Sound on is heard and
 * turning it off is silent. Navigation stays in the route.
 */
import { Children, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import {
  analyticsId,
  answerAnalytics,
  CONSENT_VERSION,
  consentSettled,
  track,
} from '@/services/analytics';
import { openAdPrivacyForm, useAdPrivacyRequired } from '@/services/ads';
import { getAppInfo } from '@/services/appInfo';
import { isLegalUrl, LEGAL_URLS, openLegalPage, type LegalKind } from '@/services/legal';
import {
  buyRemoveAds,
  openPurchasesScreen,
  restorePurchases,
  usePurchases,
} from '@/services/purchases';
import { setCrashReportsEnabled } from '@/services/sentry';
import { usePrivacy } from '@/stores/privacyStore';
import { useSettings } from '@/stores/settingsStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Icon } from '@/ui/Icon';
import { playPressCue } from '@/ui/pressCue';
import { color, radius, size, space, useScale } from '@/ui/theme';
import { Toggle } from '@/ui/Toggle';

import { appVersionLabel } from './appVersion';

const LEGAL_ROWS: readonly { kind: LegalKind; label: string; testID: string }[] = [
  { kind: 'privacy', label: 'Privacy policy', testID: 'setting-privacy' },
  { kind: 'terms', label: 'Terms of use', testID: 'setting-terms' },
];

export interface SettingsScreenProps {
  onClose: () => void;
  /** Swaps the sheet for the drill list (AC-5). */
  onHowToPlay: () => void;
}

export function SettingsScreen({ onClose, onHowToPlay }: SettingsScreenProps) {
  const scale = useScale();
  const soundOn = useSettings((s) => s.soundOn);
  const musicOn = useSettings((s) => s.musicOn);
  const hapticsOn = useSettings((s) => s.hapticsOn);
  const setSoundOn = useSettings((s) => s.setSoundOn);
  const setMusicOn = useSettings((s) => s.setMusicOn);
  const setHapticsOn = useSettings((s) => s.setHapticsOn);

  /**
   * The setter runs first, so the cue already reads the new prefs (AC-4). Spec 0017 AC-11: each
   * Sound group toggle also sends `setting_changed`.
   */
  const withCue =
    (set: (on: boolean) => void, setting: 'sound' | 'music' | 'haptics') => (next: boolean) => {
      set(next);
      playPressCue('tap');
      track({ name: 'setting_changed', props: { setting, value: next } });
    };

  return (
    <ScrollView
      testID="settings-screen"
      style={[styles.fill, { backgroundColor: color.ui.surface }]}
      contentContainerStyle={{ padding: space[5] * scale, gap: space[5] * scale }}
    >
      <View style={[styles.header, { gap: space[3] * scale }]}>
        <GameText
          variant="heading"
          color={color.ui.ink}
          accessibilityRole="header"
          style={styles.title}
        >
          Settings
        </GameText>
        <Button
          variant="icon"
          icon={<Icon name="X" />}
          accessibilityLabel="Close"
          testID="settings-close"
          onPress={onClose}
        />
      </View>

      <Group label="Sound">
        <Toggle
          label="Sound effects"
          testID="setting-sound"
          value={soundOn}
          onChange={withCue(setSoundOn, 'sound')}
        />
        <Toggle
          label="Music"
          testID="setting-music"
          value={musicOn}
          onChange={withCue(setMusicOn, 'music')}
        />
        <Toggle
          label="Haptics"
          testID="setting-haptics"
          value={hapticsOn}
          onChange={withCue(setHapticsOn, 'haptics')}
        />
      </Group>

      <Group label="Help">
        <LinkRow
          label="How to play"
          testID="setting-how-to-play"
          role="button"
          icon="Question"
          onPress={onHowToPlay}
        />
      </Group>

      <Privacy />

      <Purchases />

      <About />
    </ScrollView>
  );
}

// Spec 0018 AC-7, AC-12: the Purchases group's rows and the ad privacy row.
export const REMOVE_ADS_LABEL = 'Remove ads';
export const ADS_REMOVED_LABEL = 'Ads removed';
export const PURCHASE_PENDING_LABEL = 'Purchase pending';
export const RESTORE_LABEL = 'Restore purchase';
export const AD_PRIVACY_LABEL = 'Ad privacy choices';

export const ANALYTICS_ID_HINT = 'Quote this ID to have your stats deleted.';
export const ANALYTICS_ID_NONE = 'Not sending from this build.';

/**
 * The Privacy group (spec 0017 AC-4, AC-5). Turning analytics on counts as consent and writes
 * the same record as "Sure"; off writes the same as "No thanks". The ID row shows only while
 * analytics is allowed, as selectable text, and refreshes once each answer has been applied
 * (a no resets the ID). The privacy toggles play `tap` but never send a `setting_changed`.
 */
function Privacy() {
  const scale = useScale();
  const allowed = usePrivacy(
    (s) => s.analytics === 'granted' && s.consentVersion === CONSENT_VERSION,
  );
  const crashReports = usePrivacy((s) => s.crashReports);
  const adPrivacy = useAdPrivacyRequired();
  const [id, setId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // Reads after any answer still being applied (the consent calls are serialized).
    void consentSettled().then(() => {
      if (live) setId(allowed ? analyticsId() : null);
    });
    return () => {
      live = false;
    };
  }, [allowed]);

  return (
    <Group label="Privacy">
      <Toggle
        label="Share gameplay stats"
        testID="setting-analytics"
        value={allowed}
        onChange={(next) => {
          void answerAnalytics(next);
          playPressCue('tap');
        }}
      />
      <Toggle
        label="Send crash reports"
        testID="setting-crash-reports"
        value={crashReports}
        onChange={(next) => {
          setCrashReportsEnabled(next);
          playPressCue('tap');
        }}
      />
      {allowed && (
        <View
          testID="setting-analytics-id"
          style={{ paddingVertical: space[2] * scale, gap: space[1] * scale }}
        >
          <GameText variant="body" color={color.ui.ink}>
            Analytics ID
          </GameText>
          <GameText
            variant="caption"
            color={color.ui.ink}
            selectable
            testID="setting-analytics-id-value"
          >
            {id ?? ANALYTICS_ID_NONE}
          </GameText>
          <GameText variant="caption" color={color.ui.inkDim}>
            {ANALYTICS_ID_HINT}
          </GameText>
        </View>
      )}
      {adPrivacy && (
        <LinkRow
          label={AD_PRIVACY_LABEL}
          testID="setting-ad-privacy"
          role="button"
          onPress={() => void openAdPrivacyForm()}
        />
      )}
    </Group>
  );
}

/**
 * The Purchases group (spec 0018 AC-7 to AC-9). The Remove ads row shows once the product has
 * loaded, with the store's own price; it reads "Purchase pending" while a purchase waits, and
 * "Ads removed" with a check (not tappable) once owned. Restore purchase is always there. The
 * status line under the group is a polite live region (the service also announces it on iOS)
 * and lives only while Settings is open.
 */
function Purchases() {
  const scale = useScale();
  const { adsRemoved, product, status, message } = usePurchases();

  useEffect(() => openPurchasesScreen(), []);

  return (
    <Group
      label="Purchases"
      footer={
        <GameText
          variant="caption"
          color={color.ui.inkDim}
          testID="purchase-status"
          accessibilityLiveRegion="polite"
          style={{ minHeight: space[5] * scale }}
        >
          {message ?? ''}
        </GameText>
      }
    >
      {adsRemoved ? (
        <InfoRow label={ADS_REMOVED_LABEL} testID="setting-remove-ads" icon="Check" />
      ) : status === 'pending' ? (
        <InfoRow label={PURCHASE_PENDING_LABEL} testID="setting-remove-ads" />
      ) : product ? (
        <LinkRow
          label={REMOVE_ADS_LABEL}
          value={product.displayPrice}
          testID="setting-remove-ads"
          role="button"
          onPress={() => void buyRemoveAds('settings')}
        />
      ) : null}
      <LinkRow
        label={RESTORE_LABEL}
        testID="setting-restore-purchases"
        role="button"
        onPress={() => void restorePurchases()}
      />
    </Group>
  );
}

/**
 * The About group (AC-6, AC-7): a row per legal page whose URL is set, then the version line.
 * With no URL set the group is just the version line. The rows share one guard, so a tap burst
 * opens one browser; it clears when `openLegalPage` settles (a sheet gets no focus event).
 */
function About() {
  const scale = useScale();
  const opening = useRef(false);
  const rows = LEGAL_ROWS.filter((row) => isLegalUrl(LEGAL_URLS[row.kind]));

  const open = (kind: LegalKind) => {
    if (opening.current) return;
    opening.current = true;
    void openLegalPage(kind).finally(() => {
      opening.current = false;
    });
  };

  return (
    <Group
      label="About"
      footer={
        <GameText
          variant="caption"
          color={color.ui.inkDim}
          testID="settings-version"
          style={{ paddingTop: space[2] * scale }}
        >
          {appVersionLabel(getAppInfo())}
        </GameText>
      }
    >
      {rows.map((row) => (
        <LinkRow
          key={row.kind}
          label={row.label}
          testID={row.testID}
          role="link"
          onPress={() => open(row.kind)}
        />
      ))}
    </Group>
  );
}

/**
 * A labelled group: the `ChoiceChips` section label over a Panel style box of rows. With no rows
 * the box is left out, so an empty group never draws an empty frame; `footer` sits below.
 */
function Group({
  label,
  children,
  footer,
}: {
  label: string;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const scale = useScale();
  return (
    <View style={{ gap: space[2] * scale }}>
      <GameText
        variant="label"
        color={color.ui.ink}
        accessibilityRole="header"
        style={styles.groupLabel}
      >
        {label}
      </GameText>
      {Children.count(children) > 0 && (
        <View
          style={[
            styles.box,
            {
              borderRadius: radius.panel * scale,
              paddingHorizontal: space[4] * scale,
              paddingVertical: space[1] * scale,
            },
          ]}
        >
          {children}
        </View>
      )}
      {footer}
    </View>
  );
}

/**
 * A full width tappable row: the label left, an optional value or icon right. Plays `tap`
 * (AC-5, AC-6).
 */
function LinkRow({
  label,
  value,
  testID,
  role,
  icon,
  onPress,
}: {
  label: string;
  value?: string;
  testID: string;
  role: 'button' | 'link';
  icon?: 'Question';
  onPress: () => void;
}) {
  const scale = useScale();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={role}
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={() => {
        playPressCue('tap');
        onPress();
      }}
      style={({ pressed }) => [
        styles.row,
        {
          minHeight: Math.max(size.hit.min, size.hit.min * scale),
          gap: space[3] * scale,
          paddingVertical: space[1] * scale,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <GameText variant="body" color={color.ui.ink} style={styles.fill}>
        {label}
      </GameText>
      {value !== undefined && (
        <GameText variant="body" color={color.ui.ink} tabular>
          {value}
        </GameText>
      )}
      {icon && <Icon name={icon} size={20} color={color.ui.inkDim} />}
    </Pressable>
  );
}

/** A row that only informs (not tappable): the label left, an optional icon right. */
function InfoRow({ label, testID, icon }: { label: string; testID: string; icon?: 'Check' }) {
  const scale = useScale();
  return (
    <View
      testID={testID}
      accessible
      accessibilityLabel={label}
      style={[
        styles.row,
        {
          minHeight: Math.max(size.hit.min, size.hit.min * scale),
          gap: space[3] * scale,
          paddingVertical: space[1] * scale,
        },
      ]}
    >
      <GameText variant="body" color={color.ui.ink} style={styles.fill}>
        {label}
      </GameText>
      {icon && <Icon name={icon} size={20} color={color.ui.success} />}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { textTransform: 'uppercase', letterSpacing: 2 },
  groupLabel: { textTransform: 'uppercase', letterSpacing: 2 },
  box: {
    backgroundColor: color.ui.cardBody,
    borderColor: color.ui.surfaceEdge,
    borderWidth: 1,
  },
  row: { flexDirection: 'row', alignItems: 'center' },
});
