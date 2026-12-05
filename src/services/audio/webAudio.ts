// The Web Audio backend (spec 0012, AC-11, AC-16): react-native-audio-api, used in dev and
// production builds. One AudioContext for the app. Each one shot gets its own buffer source and
// gain, routed through the SFX bus. At most VOICE_CAP voices play; the oldest is stopped.
//
// This file imports react-native-audio-api at its top, so only `index.ts` may load it, and only
// through a lazy `require` inside try/catch (Expo Go has no such native module).

import {
  AudioContext,
  AudioManager,
  type AudioBuffer,
  type AudioBufferSourceNode,
  type GainNode,
} from 'react-native-audio-api';

import type { CueId } from './cues';
import { VOICE_CAP } from './mix';
import type { AudioEngine, PlayOptions } from './types';

interface Voice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export function createWebAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let sfxBus: GainNode | null = null;
  const buffers = new Map<CueId, AudioBuffer>();
  const voices: Voice[] = [];
  let loop: Voice | null = null;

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

    async start() {
      // AC-11: the session is set before the context exists. Ambient obeys the silent switch;
      // mixWithOthers never stops or ducks the player's own music. Android takes no focus.
      AudioManager.setSystemOptions({ ios: { category: 'ambient', options: ['mixWithOthers'] } });
      ctx = new AudioContext();
      sfxBus = ctx.createGain();
      sfxBus.connect(ctx.destination);
      if (ctx.state === 'suspended') await ctx.resume();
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

    async suspend() {
      if (ctx?.state === 'running') await ctx.suspend();
    },

    async resume() {
      if (ctx?.state === 'suspended') await ctx.resume();
    },
  };
}
