// The analytics event catalogue (spec 0017, Event catalogue): one union member per event, so a
// wrong name or property fails the typecheck. snake_case names and properties, no personal data
// and no free text. A new event means a spec update first.
//
// Type only imports: this file adds no runtime dependency on the game code.

import type { Difficulty } from '@/bots/types';
import type { CharacterId, MatchEndReason } from '@/engine';
import type { MatchMode } from '@/match/params';
import type { UnlockId } from '@/match/progression';
import type { DrillId } from '@/match/tutorial/constants';
import type { CoachMode } from '@/stores/coachStore';

/** The `match_started` properties, carried by `match_ended` too (AC-8). */
export interface MatchSetupProps {
  mode: MatchMode;
  seats: 2 | 3 | 4;
  difficulty: Difficulty;
  /** Your seat's resolved character (`random` already resolved); `null` with no characters. */
  character: CharacterId | null;
  /** Identifies a deal, not a person. */
  seed: number;
}

/** `SeatStats` in snake_case, one to one (AC-8). */
export interface MatchStatsProps {
  cards_played: number;
  chains: number;
  longest_chain: number;
  slams: number;
  stacks_passed: number;
  bomb_blasts: number;
  blitz_misses: number;
  timeouts: number;
  powers_fired: number;
}

export type MatchEndedProps = MatchSetupProps &
  MatchStatsProps &
  (
    | { result: 'win' | 'loss'; placing: number; reason: MatchEndReason; duration_ms: number }
    | { result: 'quit'; placing: null; reason: 'restart' | 'quit'; duration_ms: number }
  );

export interface TutorialProps {
  drill: DrillId | null;
  scene: number;
  mode: CoachMode;
}

export type AnalyticsEvent =
  | { name: 'analytics_enabled' }
  | { name: 'match_started'; props: MatchSetupProps }
  | { name: 'match_ended'; props: MatchEndedProps }
  | { name: 'tutorial_drill_started'; props: TutorialProps }
  | { name: 'tutorial_drill_finished'; props: TutorialProps }
  | { name: 'tutorial_scene_retried'; props: TutorialProps }
  | { name: 'tutorial_skipped'; props: TutorialProps }
  | { name: 'tutorial_left'; props: TutorialProps }
  | { name: 'level_up'; props: { level_before: number; level_after: number } }
  | { name: 'unlock_earned'; props: { unlock: UnlockId; source: 'match' | 'tutorial' } }
  | {
      name: 'setting_changed';
      props: { setting: 'sound' | 'music' | 'haptics'; value: boolean };
    }
  | { name: 'character_picker_opened' }
  | { name: 'character_picked'; props: { character: CharacterId | 'random' } }
  // Spec 0018 AC-13: ads and Remove ads. No price, transaction ID, ad unit ID or receipt.
  | { name: 'ad_shown'; props: AdShownProps }
  | { name: 'ad_reward_earned'; props: { xp: number } }
  | { name: 'remove_ads_viewed'; props: { source: RemoveAdsSource } }
  | { name: 'remove_ads_purchased'; props: { source: RemoveAdsSource } }
  | { name: 'remove_ads_restored'; props: { source: 'restore' | 'launch_check' } };

/** Spec 0018 AC-13: interstitials leave by Rematch or Home; the reward ad is on the result. */
export type AdShownProps =
  | { format: 'interstitial'; placement: 'rematch' | 'home' }
  | { format: 'rewarded'; placement: 'result' };

export type RemoveAdsSource = 'settings' | 'results';

export type AnalyticsEventName = AnalyticsEvent['name'];

/** The five screens `$screen` reports (AC-11). */
export type ScreenName = 'home' | 'profile' | 'settings' | 'how_to_play' | 'characters';
