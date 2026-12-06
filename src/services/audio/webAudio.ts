// The Web Audio backend (spec 0012, AC-11, AC-16): react-native-audio-api, used in dev and
// production builds. One AudioContext for the app. Each one shot gets its own buffer source and
// gain, routed through the SFX bus. At most VOICE_CAP voices play; the oldest is stopped. Music
// has its own bus (ramped for ducking and the screen reader gain, AC-12, AC-13), and each loop
// its own gain, so a scene change crossfades (AC-9).
//
// This file imports react-native-audio-api at its top, so only `index.ts` may load it, and only
// through a lazy `require` inside try/catch (Expo Go has no such native module).

import { Platform } from 'react-native';
import {
  AudioContext,
  AudioManager,
  type AudioBuffer,
  type AudioBufferSourceNode,
  type AudioParam,
  type GainNode,
} from 'react-native-audio-api';

import type { CueId, MusicId } from './cues';
import { MUSIC_BUS_GAIN, VOICE_CAP } from './mix';
import type { AudioEngine, PlayOptions } from './types';

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface Track extends Voice {
  id: MusicId;
}

/** Ramps a param from where it is now to `value` over `ms` (0 sets it at once). */
function rampTo(param: AudioParam, value: number, now: number, ms: number) {
  param.cancelScheduledValues(now);
  if (ms <= 0) {
    param.setValueAtTime(value, now);
    return;
  }
  param.setValueAtTime(param.value, now);
  param.linearRampToValueAtTime(value, now + ms / 1000);
}

export function createWebAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let sfxBus: GainNode | null = null;
  let musicBus: GainNode | null = null;
  const buffers = new Map<CueId, AudioBuffer>();
  const tracks = new Map<MusicId, AudioBuffer>();
  const voices: Voice[] = [];
  let loop: Voice | null = null;
  let music: Track | null = null;

  /** Fades a music track out and stops it once silent. */
  function fadeOut(track: Track, ms: number) {
    if (!ctx) return;
    const now = ctx.currentTime;
    track.source.onended = () => track.gain.disconnect();
    rampTo(track.gain.gain, 0, now, ms);
    try {
      track.source.stop(now + ms / 1000 + 0.02);
    } catch {
      track.gain.disconnect();
    }
  }

  function release(voice: Voice) {
    const i = voices.indexOf(voice);
    if (i >= 0) voices.splice(i, 1);
    voice.source.onended = null;
    voice.gain.disconnect();
  }

  function stopVoice(voice: Voice) {
    try {
      voice.source.stop();
    } catch {
      // Already stopped.
    }
    release(voice);
  }

  function voiceFor(id: CueId, gain: number): Voice | null {
    const buffer = buffers.get(id);
    if (!ctx || !sfxBus || !buffer) return null;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const node = ctx.createGain();
    node.gain.value = gain;
    source.connect(node);
    node.connect(sfxBus);
    return { source, gain: node };
  }

  return {
    name: 'webaudio',
    canDuck: true,

    async start() {
      // AC-11: the session is set before the context exists. Ambient obeys the silent switch;
      // mixWithOthers never stops or ducks the player's own music. Android takes no focus.
      AudioManager.setSystemOptions({ ios: { category: 'ambient', options: ['mixWithOthers'] } });
      const context = new AudioContext();
      ctx = context;
      try {
        sfxBus = context.createGain();
        sfxBus.connect(context.destination);
        musicBus = context.createGain();
        musicBus.gain.value = MUSIC_BUS_GAIN;
        musicBus.connect(context.destination);
        if (context.state === 'suspended') await context.resume();
      } catch (error) {
        // The service falls back to expo-audio: close this context so it never competes.
        ctx = null;
        sfxBus = null;
        musicBus = null;
        await context.close().catch(() => undefined);
        throw error;
      }
      // AC-14: iOS only. On Android a focus type would request audio focus, which AC-11 forbids.
      if (Platform.OS === 'ios') AudioManager.observeAudioInterruptions(true);
    },

    async load(id, asset) {
      if (!ctx) throw new Error('audio context not started');
      buffers.set(id, await ctx.decodeAudioData(asset));
    },

    isLoaded: (id) => buffers.has(id),

    play(id, { gain, rate, detuneCents }: PlayOptions) {
      const voice = voiceFor(id, gain);
      if (!voice) return;
      while (voices.length >= VOICE_CAP) {
        const oldest = voices[0];
        if (!oldest) break;
        stopVoice(oldest);
      }
      voice.source.playbackRate.value = rate;
      voice.source.detune.value = detuneCents;
      voice.source.onended = () => release(voice);
      voices.push(voice);
      voice.source.start();
    },

    stopAll() {
      for (const voice of [...voices]) stopVoice(voice);
    },

    startLoop(id, gain) {
      if (loop) stopVoice(loop);
      const voice = voiceFor(id, gain);
      if (!voice) return;
      voice.source.loop = true;
      loop = voice;
      voice.source.start();
    },

    setLoopGain(gain) {
      if (loop) loop.gain.gain.value = gain;
    },

    stopLoop() {
      if (loop) stopVoice(loop);
      loop = null;
    },

    async loadMusic(id, asset) {
      if (!ctx) throw new Error('audio context not started');
      tracks.set(id, await ctx.decodeAudioData(asset));
    },

    isMusicLoaded: (id) => tracks.has(id),

    playMusic(id, fadeMs) {
      if (!ctx || !musicBus || music?.id === id) return;
      if (music) fadeOut(music, fadeMs);
      music = null;
      const buffer = id ? tracks.get(id) : undefined;
      if (!id || !buffer) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain);
      gain.connect(musicBus);
      rampTo(gain.gain, 1, ctx.currentTime, fadeMs);
      source.start();
      music = { id, source, gain };
    },

    currentMusic: () => music?.id ?? null,

    setMusicGain(gain, rampMs) {
      if (ctx && musicBus) rampTo(musicBus.gain, gain, ctx.currentTime, rampMs);
    },

    async suspend() {
      if (ctx?.state === 'running') await ctx.suspend();
    },

    async resume() {
      if (ctx?.state === 'suspended') await ctx.resume();
    },

    onInterruption(fn) {
      if (Platform.OS !== 'ios') return () => undefined;
      const sub = AudioManager.addSystemEventListener('interruption', (event) =>
        fn(event.type === 'began'),
      );
      return () => sub.remove();
    },
  };
}
