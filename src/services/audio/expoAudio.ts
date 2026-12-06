// The Expo Go backend (spec 0012, AC-11, AC-16): expo-audio players. Each cue gets one player,
// and the rapid cues (`card.play`, `card.draw`) get GO_POOL_SIZE players, used round robin, so a
// chain does not cut its own tail. Pitch steps work because each player has pitch correction off,
// so a rate change moves the pitch. There is no ducking here (AC-12).
//
// Loaded only through a lazy `require` in `index.ts`, like `webAudio.ts`.

import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

import { POOLED_CUES, type CueId, type MusicId } from './cues';
import { centsToRate, GO_POOL_SIZE, MUSIC_BUS_GAIN } from './mix';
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

/** Music fades step the player volume this often. */
const FADE_STEP_MS = 50;

interface Track {
  player: AudioPlayer;
  /** 0 to 1, the track's own fade level; the player volume is this times the bus. */
  level: number;
  timer: ReturnType<typeof setInterval> | null;
}

export function createExpoAudioEngine(): AudioEngine {
  const pools = new Map<CueId, Pool>();
  const loaded = new Set<CueId>();
  let loop: AudioPlayer | null = null;
  const tracks = new Map<MusicId, Track>();
  let music: MusicId | null = null;
  let bus = MUSIC_BUS_GAIN;

  function allPlayers(): AudioPlayer[] {
    return [...pools.values()].flatMap((p) => p.players);
  }

  function setLevel(track: Track, level: number) {
    track.level = level;
    track.player.volume = level * bus;
  }

  /** Steps a track's level to `to` over `ms`, then runs `done`. */
  function fade(track: Track, to: number, ms: number, done?: () => void) {
    if (track.timer) clearInterval(track.timer);
    track.timer = null;
    const from = track.level;
    const steps = Math.max(1, Math.round(ms / FADE_STEP_MS));
    if (ms <= 0) {
      setLevel(track, to);
      done?.();
      return;
    }
    let step = 0;
    track.timer = setInterval(() => {
      step += 1;
      setLevel(track, from + ((to - from) * step) / steps);
      if (step < steps) return;
      if (track.timer) clearInterval(track.timer);
      track.timer = null;
      done?.();
    }, FADE_STEP_MS);
  }

  return {
    name: 'expoaudio',
    canDuck: false,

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

    async loadMusic(id, asset) {
      const player = createAudioPlayer(asset);
      try {
        await waitLoaded(player);
      } catch (error) {
        player.remove();
        throw error;
      }
      player.loop = true;
      player.volume = 0;
      tracks.set(id, { player, level: 0, timer: null });
    },

    isMusicLoaded: (id) => tracks.has(id),

    playMusic(id, fadeMs) {
      if (music === id) return;
      const old = music ? tracks.get(music) : undefined;
      if (old) fade(old, 0, fadeMs, () => restart(old.player));
      music = null;
      const next = id ? tracks.get(id) : undefined;
      if (!id || !next) return;
      music = id;
      if (next.timer === null) setLevel(next, 0);
      if (!next.player.playing) next.player.play();
      fade(next, 1, fadeMs);
    },

    currentMusic: () => music,

    setMusicGain(gain) {
      // No ramps here: the bus only moves for the screen reader and the music toggle fades
      // the loop itself (ducking is skipped on this backend, AC-12).
      bus = gain;
      for (const track of tracks.values()) setLevel(track, track.level);
    },

    async suspend() {
      for (const player of allPlayers()) if (player.playing) player.pause();
      for (const track of tracks.values()) if (track.player.playing) track.player.pause();
    },

    async resume() {
      if (loop) loop.play();
      const track = music ? tracks.get(music) : undefined;
      if (track) track.player.play();
    },

    onInterruption: () => () => undefined,
  };
}
