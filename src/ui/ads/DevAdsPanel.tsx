/**
 * Dev only ad pacing controls (spec 0018 AC-17), behind `/dev/ads`. Sets the pacing fields so
 * the forced ad, the reward offer and Remove ads can be checked without playing many matches.
 * "Make the next exit show an ad" sets session 2, 3 finished matches, 2 since the last ad and no
 * recent ad in one tap.
 */
import { router } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useAds, adStore } from '@/stores/adStore';
import { profileStore, useProfile } from '@/stores/profileStore';
import { purchaseStore, usePurchaseRecord } from '@/stores/purchaseStore';
import { Button } from '@/ui/Button';
import { GameText } from '@/ui/GameText';
import { Panel } from '@/ui/Panel';
import { color, space, useScale } from '@/ui/theme';

function seedEligible(): void {
  const ads = adStore.getState();
  ads.setForDev({
    sessions: Math.max(2, ads.sessions),
    matchesSinceAd: Math.max(2, ads.matchesSinceAd),
    lastAdAt: null,
  });
  const matches = profileStore.getState().stats.matches;
  if (matches < 3) profileStore.getState().setMatchesForDev(3);
}

export function DevAdsPanel() {
  const scale = useScale();
  const sessions = useAds((s) => s.sessions);
  const matchesSinceAd = useAds((s) => s.matchesSinceAd);
  const lastAdAt = useAds((s) => s.lastAdAt);
  const matches = useProfile((s) => s.stats.matches);
  const adsRemoved = usePurchaseRecord((s) => s.adsRemoved);
  const set = adStore.getState().setForDev;

  return (
    <ScrollView
      testID="dev-ads"
      style={[styles.fill, { backgroundColor: color.ui.surface }]}
      contentContainerStyle={{ padding: space[5] * scale, gap: space[4] * scale }}
    >
      <Panel title="Ad pacing (dev)">
        <GameText variant="body" testID="dev-ads-state">
          {`Sessions ${sessions} · matches ${matches} · since last ad ${matchesSinceAd} · last ad ${
            lastAdAt === null ? 'never' : new Date(lastAdAt).toLocaleTimeString()
          } · ads removed ${adsRemoved ? 'yes' : 'no'}`}
        </GameText>
        <View style={{ gap: space[3] * scale }}>
          <Button
            variant="primary"
            label="Make the next exit show an ad"
            testID="dev-ads-seed"
            onPress={seedEligible}
          />
          <Button
            variant="secondary"
            label="Session 2"
            testID="dev-ads-sessions"
            onPress={() => set({ sessions: 2 })}
          />
          <Button
            variant="secondary"
            label="2 matches since the last ad"
            testID="dev-ads-since"
            onPress={() => set({ matchesSinceAd: 2 })}
          />
          <Button
            variant="secondary"
            label="Forget the last ad"
            testID="dev-ads-last"
            onPress={() => set({ lastAdAt: null })}
          />
          <Button
            variant="secondary"
            label="3 finished matches"
            testID="dev-ads-matches"
            onPress={() => profileStore.getState().setMatchesForDev(3)}
          />
          <Button
            variant="secondary"
            label="Clear Remove ads"
            testID="dev-ads-clear-purchase"
            onPress={() => purchaseStore.getState().clearForDev()}
          />
          <Button
            variant="secondary"
            label="Home"
            testID="dev-ads-home"
            onPress={() => router.replace('/')}
          />
        </View>
      </Panel>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
