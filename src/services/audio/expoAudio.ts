// The Expo Go backend (spec 0012, AC-11, AC-16): expo-audio players. Each cue gets one player,
// and the rapid cues (`card.play`, `card.draw`) get GO_POOL_SIZE players, used round robin, so a
// chain does not cut its own tail. Pitch steps work because each player has pitch correction off,
// so a rate change moves the pitch. There is no ducking here (AC-12).
//
// Loaded only through a lazy `require` in `index.ts`, like `webAudio.ts`.

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { POOLED_CUES, type CueId } from './cues';
import { centsToRate, GO_POOL_SIZE } from './mix';
import type { AudioEngine, PlayOptions } from './types';

interface Pool {
  players: AudioPlayer[];
  next: number;
}

/** How long `load` waits for a player to report it is loaded. */
const LOAD_TIMEOUT_MS = 5000;

function waitLoaded(player: AudioPlayer): Promise<void> {
  if (player.isLoaded) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      sub.remove();
      reject(new Error('load timed out'));
    }, LOAD_TIMEOUT_MS);
    const sub = player.addListener('playbackStatusUpdate', (status) => {
      if (!status.isLoaded) return;
      clearTimeout(timer);
      sub.remove();
      resolve();
    });
  });
}

function restart(player: AudioPlayer) {
  player.pause();
  void player.seekTo(0).catch(() => undefined);
}

export function createExpoAudioEngine(): AudioEngine {
  const pools = new Map<CueId, Pool>();
  const loaded = new Set<CueId>();
  let loop: AudioPlayer | null = null;

  function allPlayers(): AudioPlayer[] {
    return [...pools.values()].flatMap((p) => p.players);
  }

  return {
    name: 'expoaudio',

    async start() {
      // AC-11: the silent switch mutes us, and the player's own music keeps playing.
      await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' });
    },

    async load(id, asset) {
      const size = POOLED_CUES.includes(id) ? GO_POOL_SIZE : 1;
      const players = Array.from({ length: size }, () => {
        const player = createAudioPlayer(asset);
        player.shouldCorrectPitch = false;
        return player;
      });
      pools.set(id, { players, next: 0 });
      try {
        await Promise.all(players.map(waitLoaded));
      } catch (error) {
        for (const p of players) p.remove();
        pools.delete(id);
        throw error;
      }
      loaded.add(id);
    },

    isLoaded: (id) => loaded.has(id),

    play(id, { gain, rate, detuneCents }: PlayOptions) {
      const pool = pools.get(id);
      if (!pool || !loaded.has(id)) return;
      const player = pool.players[pool.next % pool.players.length];
      pool.next += 1;
      if (!player || player === loop) return;
      player.volume = gain;
      player.loop = false;
      player.setPlaybackRate(rate * centsToRate(detuneCents));
      if (player.playing || player.currentTime > 0) {
        void player.seekTo(0).then(
          () => player.play(),
          () => undefined,
        );
      } else {
        player.play();
      }
    },

    stopAll() {
      for (const player of allPlayers()) if (player !== loop && player.playing) restart(player);
    },

    startLoop(id, gain) {
      const player = pools.get(id)?.players[0];
      if (!player || !loaded.has(id)) return;
      if (loop && loop !== player) restart(loop);
      loop = player;
      player.volume = gain;
      player.loop = true;
      player.setPlaybackRate(1);
      if (!player.playing) player.play();
    },

    setLoopGain(gain) {
      if (loop) loop.volume = gain;
    },

    stopLoop() {
      if (loop) {
        loop.loop = false;
        restart(loop);
      }
      loop = null;
    },

    async suspend() {
      for (const player of allPlayers()) if (player.playing) player.pause();
    },

    async resume() {
      if (loop) loop.play();
    },
  };
}
