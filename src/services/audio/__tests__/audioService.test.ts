// Spec 0012 AC-1, AC-15, AC-16: the backend pick, the fall through, failing silent with one
// warning a session, and the prefs gates on every cue.
import * as Sentry from '@sentry/react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';

import {
  backendName,
  CUE_IDS,
  duck,
  playCue,
  resetAudioForTests,
  setLoopGain,
  startAudio,
  startLoop,
  unduck,
  type CueId,
} from '../index';
import { SAME_CUE_GAP_MS } from '../mix';
import type { AudioEngine } from '../types';
import { settingsStore } from '@/stores/settingsStore';

interface FakeEngine extends AudioEngine {
  loaded: Set<CueId>;
  played: CueId[];
  play: jest.Mock;
  stopAll: jest.Mock;
  stopLoop: jest.Mock;
  startLoop: jest.Mock;
}

function fakeEngine(name: 'webaudio' | 'expoaudio', failing: Set<CueId> = new Set()): FakeEngine {
  const loaded = new Set<CueId>();
  const played: CueId[] = [];
  return {
    name,
    loaded,
    played,
    start: jest.fn(() => Promise.resolve()),
    load: jest.fn((id: CueId) =>
      failing.has(id) ? Promise.reject(new Error('decode')) : (loaded.add(id), Promise.resolve()),
    ),
    isLoaded: (id: CueId) => loaded.has(id),
    play: jest.fn((id: CueId) => {
      if (loaded.has(id)) played.push(id);
    }),
    stopAll: jest.fn(),
    startLoop: jest.fn(),
    setLoopGain: jest.fn(),
    stopLoop: jest.fn(),
    suspend: jest.fn(() => Promise.resolve()),
    resume: jest.fn(() => Promise.resolve()),
    canDuck: name === 'webaudio',
    loadMusic: jest.fn(() => Promise.resolve()),
    isMusicLoaded: () => false,
    playMusic: jest.fn(),
    currentMusic: () => null,
    setMusicGain: jest.fn(),
    onInterruption: () => () => undefined,
  };
}

let mockWeb: () => AudioEngine;
let mockGo: () => AudioEngine;

jest.mock('../webAudio', () => ({ createWebAudioEngine: () => mockWeb() }));
jest.mock('../expoAudio', () => ({ createExpoAudioEngine: () => mockGo() }));

function setEnvironment(env: ExecutionEnvironment) {
  Object.defineProperty(Constants, 'executionEnvironment', { value: env, configurable: true });
}

function failingStart(name: 'webaudio' | 'expoaudio'): AudioEngine {
  const engine = fakeEngine(name);
  engine.start = jest.fn(() => Promise.reject(new Error('no audio')));
  return engine;
}

const audioCrumbs = () =>
  (Sentry.addBreadcrumb as jest.Mock).mock.calls.filter(([c]) => c.category === 'audio');

beforeEach(() => {
  jest.clearAllMocks();
  resetAudioForTests();
  settingsStore.setState({ soundOn: true, musicOn: true, hapticsOn: true });
  setEnvironment(ExecutionEnvironment.Bare);
});

// The music lifecycle arms a real idle timer and an AppState listener; reset after the last
// test too, so nothing outlives the suite.
afterEach(() => {
  resetAudioForTests();
});

describe('the backend pick', () => {
  it('uses Web Audio in a dev or production build and decodes every cue', async () => {
    const web = fakeEngine('webaudio');
    mockWeb = () => web;
    mockGo = () => fakeEngine('expoaudio');
    await startAudio();
    expect(backendName()).toBe('webaudio');
    expect(web.loaded.size).toBe(CUE_IDS.length);
  });

  it('uses expo-audio in Expo Go and never loads Web Audio', async () => {
    setEnvironment(ExecutionEnvironment.StoreClient);
    mockWeb = jest.fn(() => fakeEngine('webaudio'));
    mockGo = () => fakeEngine('expoaudio');
    await startAudio();
    expect(backendName()).toBe('expoaudio');
    expect(mockWeb).not.toHaveBeenCalled();
  });

  it('falls through to expo-audio when Web Audio fails to start', async () => {
    mockWeb = () => failingStart('webaudio');
    mockGo = () => fakeEngine('expoaudio');
    await startAudio();
    expect(backendName()).toBe('expoaudio');
    expect(audioCrumbs()).toHaveLength(1);
  });

  it('falls through when the Web Audio module itself fails to load', async () => {
    mockWeb = () => {
      throw new Error('native module missing');
    };
    mockGo = () => fakeEngine('expoaudio');
    await startAudio();
    expect(backendName()).toBe('expoaudio');
  });

  it('starts once, however often it is called', async () => {
    const web = fakeEngine('webaudio');
    mockWeb = () => web;
    await Promise.all([startAudio(), startAudio()]);
    await startAudio();
    expect(web.start).toHaveBeenCalledTimes(1);
  });
});

describe('failing silent', () => {
  it('settles on none, makes every cue a no-op, and warns once a session', async () => {
    mockWeb = () => failingStart('webaudio');
    mockGo = () => failingStart('expoaudio');
    await expect(startAudio()).resolves.toBeUndefined();
    expect(backendName()).toBe('none');
    expect(() => playCue('deal')).not.toThrow();
    expect(() => startLoop('bomb.fuse', 1)).not.toThrow();
    expect(audioCrumbs()).toHaveLength(2);
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(1);
    expect(Sentry.captureMessage).toHaveBeenCalledWith('audio.unavailable', 'warning');
  });

  it('leaves only a cue that fails to decode silent', async () => {
    const web = fakeEngine('webaudio', new Set<CueId>(['skip']));
    mockWeb = () => web;
    await startAudio();
    playCue('skip');
    playCue('deal');
    expect(web.played).toEqual(['deal']);
    expect(audioCrumbs().map(([c]) => c.message)).toEqual(['skip']);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('swallows an error thrown while playing', async () => {
    const web = fakeEngine('webaudio');
    web.play.mockImplementation(() => {
      throw new Error('boom');
    });
    mockWeb = () => web;
    await startAudio();
    expect(() => playCue('deal')).not.toThrow();
  });
});

describe('the prefs gates', () => {
  let web: FakeEngine;

  beforeEach(async () => {
    web = fakeEngine('webaudio');
    mockWeb = () => web;
    await startAudio();
  });

  it('plays nothing while sound is off', () => {
    settingsStore.getState().setSoundOn(false);
    playCue('deal');
    startLoop('bomb.fuse', 1);
    expect(web.play).not.toHaveBeenCalled();
    expect(web.startLoop).not.toHaveBeenCalled();
  });

  it('stops every voice and the fuse loop when sound turns off', () => {
    settingsStore.getState().setSoundOn(false);
    expect(web.stopAll).toHaveBeenCalledTimes(1);
    expect(web.stopLoop).toHaveBeenCalledTimes(1);
  });

  it('does not gate cues on music', () => {
    settingsStore.getState().setMusicOn(false);
    playCue('match.win');
    expect(web.played).toEqual(['match.win']);
  });
});

describe('the same cue gap', () => {
  let web: FakeEngine;

  beforeEach(async () => {
    web = fakeEngine('webaudio');
    mockWeb = () => web;
    await startAudio();
  });

  it(`drops the same cue within ${SAME_CUE_GAP_MS} ms`, () => {
    playCue('deal', {}, 1000);
    playCue('deal', {}, 1000 + SAME_CUE_GAP_MS - 1);
    playCue('deal', {}, 1000 + SAME_CUE_GAP_MS);
    expect(web.played).toEqual(['deal', 'deal']);
  });

  it('lets chain links repeat', () => {
    playCue('card.play', { repeat: true }, 1000);
    playCue('card.play', { repeat: true }, 1001);
    expect(web.played).toEqual(['card.play', 'card.play']);
  });

  it('never gaps two different cues', () => {
    playCue('deal', {}, 1000);
    playCue('skip', {}, 1000);
    expect(web.played).toEqual(['deal', 'skip']);
  });
});

describe('ducking for an ad (spec 0018 AC-5)', () => {
  it('silences the loop, the cues and the music, then puts the saved loop gain back', async () => {
    const web = fakeEngine('webaudio');
    mockWeb = () => web;
    mockGo = () => fakeEngine('expoaudio');
    await startAudio();
    startLoop('bomb.fuse', 0.6);
    const setMusicGain = web.setMusicGain as jest.Mock;
    const setLoop = web.setLoopGain as jest.Mock;

    duck();
    duck();
    expect(setLoop.mock.calls).toEqual([[0]]);
    expect(setMusicGain).toHaveBeenLastCalledWith(0, 0);

    // The director changes the fuse gain while the ad shows: saved, not applied.
    setLoopGain(0.9);
    expect(setLoop.mock.calls).toEqual([[0]]);
    playCue('card.play');
    expect(web.play).not.toHaveBeenCalled();

    unduck();
    unduck();
    expect(setLoop.mock.calls).toEqual([[0], [0.9]]);
    expect(setMusicGain.mock.lastCall![0]).toBeGreaterThan(0);
    playCue('card.play');
    expect(web.played).toEqual(['card.play']);
  });

  it('a loop started while ducked starts silent', async () => {
    const web = fakeEngine('webaudio');
    mockWeb = () => web;
    mockGo = () => fakeEngine('expoaudio');
    await startAudio();
    duck();
    startLoop('bomb.fuse', 0.6);
    expect(web.startLoop).toHaveBeenLastCalledWith('bomb.fuse', 0);
    unduck();
    expect(web.setLoopGain).toHaveBeenLastCalledWith(0.6);
  });
});
