// Spec 0012 AC-11 and AC-16: both backends pass the same contract against mocks, plus the
// checks that only make sense for one of them (voice cap, player pool, session setup).
import { AudioContext, AudioManager } from 'react-native-audio-api';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import type { CueId } from '../cues';
import { createExpoAudioEngine } from '../expoAudio';
import { GO_POOL_SIZE, VOICE_CAP } from '../mix';
import type { AudioEngine } from '../types';
import { createWebAudioEngine } from '../webAudio';

jest.mock('react-native-audio-api', () => {
  const mock = jest.requireActual('react-native-audio-api/mock');
  // The mock trails the real 1.0 API in two places: buffer sources have no `detune` param,
  // and the session call lives on the AudioManager instance as `setSystemOptions`.
  const create = mock.BaseAudioContext.prototype.createBufferSource;
  mock.BaseAudioContext.prototype.createBufferSource = function (...args: unknown[]) {
    const source = create.apply(this, args);
    source.detune ??= { value: 0 };
    return source;
  };
  return {
    ...mock,
    AudioManager: {
      setSystemOptions: jest.fn(),
      observeAudioInterruptions: jest.fn(),
      addSystemEventListener: jest.fn(() => ({ remove: jest.fn() })),
    },
  };
});

interface FakePlayer {
  isLoaded: boolean;
  playing: boolean;
  currentTime: number;
  volume: number;
  loop: boolean;
  shouldCorrectPitch: boolean;
  rate: number;
  play: jest.Mock;
  pause: jest.Mock;
  seekTo: jest.Mock;
  setPlaybackRate: jest.Mock;
  addListener: jest.Mock;
  remove: jest.Mock;
}

const BROKEN_ASSET = 999;

jest.mock('expo-audio', () => {
  const players: unknown[] = [];
  return {
    __players: players,
    setAudioModeAsync: jest.fn(() => Promise.resolve()),
    createAudioPlayer: jest.fn((asset: number) => {
      if (asset === 999) throw new Error('cannot decode');
      const player: Record<string, unknown> = {
        isLoaded: true,
        playing: false,
        currentTime: 0,
        volume: 1,
        loop: false,
        shouldCorrectPitch: true,
        rate: 1,
        addListener: jest.fn(() => ({ remove: jest.fn() })),
        remove: jest.fn(),
      };
      player.play = jest.fn(() => {
        player.playing = true;
      });
      player.pause = jest.fn(() => {
        player.playing = false;
      });
      player.seekTo = jest.fn(() => Promise.resolve());
      player.setPlaybackRate = jest.fn((rate: number) => {
        player.rate = rate;
      });
      players.push(player);
      return player;
    }),
  };
});

function expoPlayers(): FakePlayer[] {
  return (jest.requireMock('expo-audio') as { __players: FakePlayer[] }).__players;
}

const ASSET = 1;
const opts = { gain: 1, rate: 1, detuneCents: 0 };

beforeEach(() => {
  jest.clearAllMocks();
  expoPlayers().length = 0;
});

describe.each<[string, () => AudioEngine]>([
  ['webaudio', createWebAudioEngine],
  ['expoaudio', createExpoAudioEngine],
])('the %s backend contract', (name, create) => {
  let engine: AudioEngine;

  beforeEach(async () => {
    engine = create();
    await engine.start();
  });

  it('reports its name', () => {
    expect(engine.name).toBe(name);
  });

  it('treats a cue that is not loaded as a no-op', () => {
    expect(engine.isLoaded('deal')).toBe(false);
    expect(() => engine.play('deal', opts)).not.toThrow();
    expect(() => engine.startLoop('bomb.fuse', 1)).not.toThrow();
  });

  it('loads and plays a cue', async () => {
    await engine.load('deal', ASSET);
    expect(engine.isLoaded('deal')).toBe(true);
    expect(() => engine.play('deal', { gain: 0.5, rate: 1.5, detuneCents: 30 })).not.toThrow();
  });

  it('rejects a broken asset and leaves only that cue silent', async () => {
    await engine.load('deal', ASSET);
    if (name === 'webaudio') {
      jest.spyOn(AudioContext.prototype, 'decodeAudioData').mockRejectedValueOnce(new Error('bad'));
    }
    await expect(engine.load('skip', BROKEN_ASSET)).rejects.toThrow();
    expect(engine.isLoaded('skip')).toBe(false);
    expect(engine.isLoaded('deal')).toBe(true);
  });

  it('runs the loop and stops everything without throwing', async () => {
    await engine.load('bomb.fuse', ASSET);
    await engine.load('deal', ASSET);
    engine.play('deal', opts);
    engine.startLoop('bomb.fuse', 0.5);
    engine.setLoopGain(1);
    engine.stopAll();
    engine.stopLoop();
    await expect(engine.suspend()).resolves.toBeUndefined();
    await expect(engine.resume()).resolves.toBeUndefined();
  });

  it('plays nothing for a music loop that is not loaded', () => {
    expect(engine.isMusicLoaded('music.menu')).toBe(false);
    engine.playMusic('music.menu', 800);
    expect(engine.currentMusic()).toBeNull();
  });

  it('crossfades between loops and fades out to none', async () => {
    await engine.loadMusic('music.menu', ASSET);
    await engine.loadMusic('music.match', ASSET);
    expect(engine.isMusicLoaded('music.menu')).toBe(true);
    // The fades step on timers: keep them fake and run them out, so none outlives the suite.
    jest.useFakeTimers();
    try {
      engine.playMusic('music.menu', 800);
      expect(engine.currentMusic()).toBe('music.menu');
      engine.playMusic('music.menu', 800);
      expect(engine.currentMusic()).toBe('music.menu');
      engine.playMusic('music.match', 800);
      expect(engine.currentMusic()).toBe('music.match');
      engine.playMusic(null, 300);
      expect(engine.currentMusic()).toBeNull();
      expect(() => engine.setMusicGain(0.2, 30)).not.toThrow();
      jest.runOnlyPendingTimers();
      jest.advanceTimersByTime(1000);
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives an interruption subscription that unsubscribes', () => {
    const off = engine.onInterruption(() => undefined);
    expect(() => off()).not.toThrow();
  });

  it('only ducks on Web Audio (AC-12)', () => {
    expect(engine.canDuck).toBe(name === 'webaudio');
  });
});

describe('the webaudio backend', () => {
  it('sets an ambient, mix with others session before the context', async () => {
    const engine = createWebAudioEngine();
    await engine.start();
    expect(AudioManager.setSystemOptions).toHaveBeenCalledWith({
      ios: { category: 'ambient', options: ['mixWithOthers'] },
    });
  });

  it('closes its context and rethrows when start fails, so the fallback never competes', async () => {
    jest.spyOn(AudioContext.prototype, 'state', 'get').mockReturnValue('suspended');
    jest.spyOn(AudioContext.prototype, 'resume').mockRejectedValueOnce(new Error('no session'));
    const close = jest.spyOn(AudioContext.prototype, 'close');
    const engine = createWebAudioEngine();
    try {
      await expect(engine.start()).rejects.toThrow('no session');

      expect(close).toHaveBeenCalledTimes(1);
      await expect(engine.load('deal', ASSET)).rejects.toThrow('audio context not started');
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('follows iOS interruptions (AC-14)', async () => {
    const engine = createWebAudioEngine();
    await engine.start();
    expect(AudioManager.observeAudioInterruptions).toHaveBeenCalledWith(true);
    const seen: boolean[] = [];
    engine.onInterruption((began) => seen.push(began));
    const handler = (AudioManager.addSystemEventListener as jest.Mock).mock.calls.at(-1)?.[1];
    handler({ type: 'began', shouldResume: false });
    handler({ type: 'ended', shouldResume: true });
    expect(seen).toEqual([true, false]);
  });

  it('sets rate and detune on the voice', async () => {
    const spy = jest.spyOn(AudioContext.prototype, 'createBufferSource');
    const engine = createWebAudioEngine();
    await engine.start();
    await engine.load('card.play', ASSET);
    engine.play('card.play', { gain: 0.5, rate: 1.25, detuneCents: -40 });
    const source = spy.mock.results.at(-1)?.value;
    expect(source.playbackRate.value).toBe(1.25);
    expect(source.detune.value).toBe(-40);
  });

  it(`caps voices at ${VOICE_CAP}, stopping the oldest`, async () => {
    const spy = jest.spyOn(AudioContext.prototype, 'createBufferSource');
    const engine = createWebAudioEngine();
    await engine.start();
    await engine.load('card.play', ASSET);
    for (let i = 0; i < VOICE_CAP + 1; i++) engine.play('card.play', opts);
    const first = spy.mock.results[0]?.value;
    const second = spy.mock.results[1]?.value;
    const stopFirst = jest.spyOn(first, 'stop');
    const stopSecond = jest.spyOn(second, 'stop');
    engine.play('card.play', opts);
    expect(stopSecond).toHaveBeenCalled();
    expect(stopFirst).not.toHaveBeenCalled(); // already dropped by the 17th voice
  });
});

describe('the expoaudio backend', () => {
  it('sets silent switch and mix with others on start', async () => {
    await createExpoAudioEngine().start();
    expect(setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentMode: false,
      interruptionMode: 'mixWithOthers',
    });
  });

  it.each<CueId>(['card.play', 'card.draw'])(
    `keeps ${GO_POOL_SIZE} players for %s, round robin`,
    async (id) => {
      const engine = createExpoAudioEngine();
      await engine.load(id, ASSET);
      expect(createAudioPlayer).toHaveBeenCalledTimes(GO_POOL_SIZE);
      for (let i = 0; i < GO_POOL_SIZE; i++) engine.play(id, opts);
      expect(expoPlayers().every((p) => p.play.mock.calls.length === 1)).toBe(true);
    },
  );

  it('keeps one player for other cues', async () => {
    await createExpoAudioEngine().load('deal', ASSET);
    expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  });

  it('turns pitch correction off so the rate moves the pitch', async () => {
    const engine = createExpoAudioEngine();
    await engine.load('deal', ASSET);
    engine.play('deal', { gain: 0.5, rate: 2, detuneCents: 1200 });
    const [player] = expoPlayers();
    expect(player?.shouldCorrectPitch).toBe(false);
    expect(player?.rate).toBeCloseTo(4);
    expect(player?.volume).toBe(0.5);
  });

  it('fades music by stepping the player volume against the bus', async () => {
    jest.useFakeTimers();
    try {
      const engine = createExpoAudioEngine();
      await engine.loadMusic('music.menu', ASSET);
      const [player] = expoPlayers();
      engine.setMusicGain(0.5, 0);
      engine.playMusic('music.menu', 200);
      expect(player?.playing).toBe(true);
      jest.advanceTimersByTime(200);
      expect(player?.volume).toBeCloseTo(0.5);
      expect(player?.loop).toBe(true);
      engine.playMusic(null, 200);
      jest.advanceTimersByTime(200);
      expect(player?.volume).toBeCloseTo(0);
      expect(player?.playing).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('loops one player and stops it', async () => {
    const engine = createExpoAudioEngine();
    await engine.load('bomb.fuse', ASSET);
    engine.startLoop('bomb.fuse', 0.5);
    const [player] = expoPlayers();
    expect(player?.loop).toBe(true);
    expect(player?.playing).toBe(true);
    engine.stopLoop();
    expect(player?.playing).toBe(false);
  });
});
