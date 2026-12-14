// Spec 0012 AC-9, AC-10, AC-12, AC-13, AC-14: music scenes and crossfades, the holds (music off,
// other audio, background), ducking, the screen reader gain, and the context lifecycle.
import { AppState, type AppStateStatus } from 'react-native';

import { isOtherAudioPlaying } from '@/services/otherAudio';
import { settingsStore } from '@/stores/settingsStore';

import type { MusicId } from '../cues';
import {
  CROSSFADE_MS,
  DUCK_ATTACK_MS,
  DUCK_GAIN,
  DUCK_HOLD_MS,
  DUCK_RELEASE_MS,
  IDLE_SUSPEND_MS,
  MATCH_END_FADE_MS,
  MUSIC_BUS_GAIN,
  MUSIC_TOGGLE_FADE_MS,
  READER_MUSIC_GAIN,
} from '../mix';
import {
  attachMusic,
  duckMusic,
  endMatchMusic,
  openMusicLoads,
  resetMusicForTests,
  restartMatchMusic,
  setMusicScene,
  wakeAudio,
} from '../music';
import type { AudioEngine } from '../types';

jest.mock('@/services/otherAudio', () => ({ isOtherAudioPlaying: jest.fn(() => false) }));

let readerListener: ((on: boolean) => void) | null = null;
jest.mock('@/services/screenReader', () => ({
  onScreenReaderChange: (fn: (on: boolean) => void) => {
    readerListener = fn;
    return () => {
      readerListener = null;
    };
  },
}));

const other = isOtherAudioPlaying as jest.Mock;

interface FakeEngine extends AudioEngine {
  playMusic: jest.Mock;
  setMusicGain: jest.Mock;
  suspend: jest.Mock;
  resume: jest.Mock;
  loadMusic: jest.Mock;
  interrupt(began: boolean): void;
}

function fakeEngine(canDuck = true): FakeEngine {
  const loaded = new Set<MusicId>();
  let current: MusicId | null = null;
  let interruption: ((began: boolean) => void) | null = null;
  return {
    name: canDuck ? 'webaudio' : 'expoaudio',
    canDuck,
    start: jest.fn(() => Promise.resolve()),
    load: jest.fn(() => Promise.resolve()),
    isLoaded: () => true,
    play: jest.fn(),
    stopAll: jest.fn(),
    startLoop: jest.fn(),
    setLoopGain: jest.fn(),
    stopLoop: jest.fn(),
    loadMusic: jest.fn((id: MusicId) => {
      loaded.add(id);
      return Promise.resolve();
    }),
    isMusicLoaded: (id) => loaded.has(id),
    playMusic: jest.fn((id: MusicId | null) => {
      current = id && loaded.has(id) ? id : null;
    }),
    currentMusic: () => current,
    setMusicGain: jest.fn(),
    suspend: jest.fn(() => Promise.resolve()),
    resume: jest.fn(() => Promise.resolve()),
    onInterruption: (fn) => {
      interruption = fn;
      return () => {
        interruption = null;
      };
    },
    interrupt: (began) => interruption?.(began),
  };
}

let appListener: ((state: AppStateStatus) => void) | null = null;
let engine: FakeEngine;

/** Lets the load promises and the chained context calls settle. */
async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

const lastPlay = () => engine.playMusic.mock.calls.at(-1);

async function boot(canDuck = true) {
  engine = fakeEngine(canDuck);
  attachMusic(engine);
  openMusicLoads();
  await flush();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  resetMusicForTests();
  other.mockReturnValue(false);
  settingsStore.setState({ soundOn: true, musicOn: true, hapticsOn: true });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
    appListener = fn as (state: AppStateStatus) => void;
    return { remove: () => (appListener = null) };
  });
});

afterEach(() => {
  resetMusicForTests();
  jest.useRealTimers();
});

describe('scenes (AC-9)', () => {
  it('loads the menu loop, then the match loop for setup, and plays the menu loop', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    expect(engine.loadMusic.mock.calls.map((c) => c[0])).toEqual(['music.menu', 'music.match']);
    expect(engine.currentMusic()).toBe('music.menu');
  });

  it('crossfades between scenes', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    setMusicScene('match');
    expect(lastPlay()).toEqual(['music.match', CROSSFADE_MS]);
    setMusicScene('menu');
    expect(lastPlay()).toEqual(['music.menu', CROSSFADE_MS]);
  });

  it('starts the scene loop once it finishes decoding', async () => {
    engine = fakeEngine();
    attachMusic(engine);
    setMusicScene('match');
    expect(engine.loadMusic).not.toHaveBeenCalled(); // SFX first (AC-20)
    openMusicLoads();
    await flush();
    expect(engine.currentMusic()).toBe('music.match');
  });

  it('tries a loop again on the next scene change after its decode failed', async () => {
    engine = fakeEngine();
    const realLoad = engine.loadMusic.getMockImplementation()!;
    engine.loadMusic.mockImplementationOnce(() => Promise.reject(new Error('decode failed')));
    attachMusic(engine);
    openMusicLoads();
    setMusicScene('menu');
    await flush();
    expect(engine.isMusicLoaded('music.menu')).toBe(false);

    engine.loadMusic.mockImplementation(realLoad);
    setMusicScene('match');
    setMusicScene('menu');
    await flush();

    const menuLoads = engine.loadMusic.mock.calls.filter(([id]) => id === 'music.menu');
    expect(menuLoads).toHaveLength(2);
    expect(engine.currentMusic()).toBe('music.menu');
  });

  it('fades the match loop at matchOver and brings it back for the next match', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    endMatchMusic();
    expect(lastPlay()).toEqual([null, MATCH_END_FADE_MS]);
    restartMatchMusic();
    expect(lastPlay()).toEqual(['music.match', CROSSFADE_MS]);
  });

  it('starts the menu loop on leaving an ended match', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    endMatchMusic();
    setMusicScene('menu');
    expect(engine.currentMusic()).toBe('music.menu');
  });

  it('music off fades the loop out and on starts the scene loop again (AC-1)', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    settingsStore.getState().setMusicOn(false);
    expect(lastPlay()).toEqual([null, MUSIC_TOGGLE_FADE_MS]);
    setMusicScene('match');
    expect(engine.currentMusic()).toBeNull();
    settingsStore.getState().setMusicOn(true);
    expect(lastPlay()).toEqual(['music.match', MUSIC_TOGGLE_FADE_MS]);
  });
});

describe('their music first (AC-10)', () => {
  it('starts no loop while another app plays', async () => {
    other.mockReturnValue(true);
    await boot();
    setMusicScene('menu');
    await flush();
    expect(engine.currentMusic()).toBeNull();
    expect(engine.playMusic.mock.calls.every(([id]) => id === null)).toBe(true);
  });

  it('checks again before a loop starts', async () => {
    other.mockReturnValue(true);
    await boot();
    setMusicScene('menu');
    await flush();
    other.mockReturnValue(false);
    setMusicScene('match');
    expect(engine.currentMusic()).toBe('music.match');
  });

  it('checks again on return to the foreground and steps aside', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    appListener?.('background');
    other.mockReturnValue(true);
    appListener?.('active');
    expect(engine.currentMusic()).toBeNull();
  });
});

describe('ducking (AC-12)', () => {
  const ducked = MUSIC_BUS_GAIN * DUCK_GAIN;

  it('drops the bus, holds, then recovers', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    engine.setMusicGain.mockClear();
    duckMusic();
    expect(engine.setMusicGain).toHaveBeenLastCalledWith(ducked, DUCK_ATTACK_MS);
    jest.advanceTimersByTime(DUCK_ATTACK_MS + DUCK_HOLD_MS - 1);
    expect(engine.setMusicGain).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(engine.setMusicGain).toHaveBeenLastCalledWith(MUSIC_BUS_GAIN, DUCK_RELEASE_MS);
  });

  it('extends the hold on an overlapping duck instead of stacking', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    engine.setMusicGain.mockClear();
    duckMusic();
    jest.advanceTimersByTime(300);
    duckMusic();
    expect(engine.setMusicGain).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(DUCK_ATTACK_MS + DUCK_HOLD_MS - 1);
    expect(engine.setMusicGain).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    expect(engine.setMusicGain).toHaveBeenLastCalledWith(MUSIC_BUS_GAIN, DUCK_RELEASE_MS);
  });

  it('is a no-op with no loop playing, or on the expo-audio backend', async () => {
    await boot();
    engine.setMusicGain.mockClear();
    duckMusic();
    expect(engine.setMusicGain).not.toHaveBeenCalled();
    resetMusicForTests();
    await boot(false);
    setMusicScene('menu');
    await flush();
    engine.setMusicGain.mockClear();
    duckMusic();
    expect(engine.setMusicGain).not.toHaveBeenCalled();
  });
});

describe('the screen reader gain (AC-13)', () => {
  it('multiplies the bus live while a reader is on', async () => {
    await boot();
    readerListener?.(true);
    expect(engine.setMusicGain).toHaveBeenLastCalledWith(
      MUSIC_BUS_GAIN * READER_MUSIC_GAIN,
      MUSIC_TOGGLE_FADE_MS,
    );
    readerListener?.(false);
    expect(engine.setMusicGain).toHaveBeenLastCalledWith(MUSIC_BUS_GAIN, MUSIC_TOGGLE_FADE_MS);
  });
});

describe('the lifecycle (AC-14)', () => {
  it('suspends in the background and resumes in the foreground', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    appListener?.('background');
    await flush();
    expect(engine.suspend).toHaveBeenCalledTimes(1);
    appListener?.('active');
    await flush();
    expect(engine.resume).toHaveBeenCalledTimes(1);
    expect(engine.currentMusic()).toBe('music.match');
  });

  it('suspends on an interruption and resumes when it ends', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    engine.interrupt(true);
    await flush();
    expect(engine.suspend).toHaveBeenCalledTimes(1);
    engine.interrupt(false);
    await flush();
    expect(engine.resume).toHaveBeenCalledTimes(1);
  });

  it('stays suspended after an interruption ends in the background', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    engine.interrupt(true);
    appListener?.('background');
    engine.interrupt(false);
    await flush();
    expect(engine.resume).not.toHaveBeenCalled();
  });

  it('resumes on return to the foreground when the interruption never sent ended', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    engine.interrupt(true);
    appListener?.('background');
    await flush();
    expect(engine.suspend).toHaveBeenCalledTimes(1);
    // iOS ended the interruption while the app was suspended, and never told us.
    appListener?.('active');
    await flush();
    expect(engine.resume).toHaveBeenCalledTimes(1);
    expect(engine.currentMusic()).toBe('music.match');
  });

  it('tries the resume again after iOS refuses it', async () => {
    await boot();
    setMusicScene('match');
    await flush();
    engine.interrupt(true);
    await flush();
    engine.resume.mockImplementationOnce(() => Promise.reject(new Error('session busy')));
    engine.interrupt(false);
    await flush();
    expect(engine.resume).toHaveBeenCalledTimes(1);
    // The next cue tries again.
    wakeAudio();
    await flush();
    expect(engine.resume).toHaveBeenCalledTimes(2);
  });

  it('suspends when idle with no music and no match, and the next cue wakes it', async () => {
    settingsStore.setState({ musicOn: false });
    await boot();
    setMusicScene('menu');
    jest.advanceTimersByTime(IDLE_SUSPEND_MS);
    await flush();
    expect(engine.suspend).toHaveBeenCalledTimes(1);
    wakeAudio();
    await flush();
    expect(engine.resume).toHaveBeenCalledTimes(1);
  });

  it('never idles on the match screen or while music plays', async () => {
    await boot();
    setMusicScene('menu');
    await flush();
    jest.advanceTimersByTime(IDLE_SUSPEND_MS * 2);
    settingsStore.setState({ musicOn: false });
    setMusicScene('match');
    jest.advanceTimersByTime(IDLE_SUSPEND_MS * 2);
    await flush();
    expect(engine.suspend).not.toHaveBeenCalled();
  });
});
