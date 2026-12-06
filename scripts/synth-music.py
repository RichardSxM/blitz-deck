#!/usr/bin/env python3
"""Renders Blitz Deck's two music loops (spec 0012, AC-9, AC-18) from code.

Built from the same palette as the SFX (`synth-sfx.py`: FM plucks, detuned saws, sub thumps,
filtered noise, the small room reverb), in the same key of A major, so music and SFX sound like
one game. The output is ours, dedicated to the public domain (CC0) in `assets/sounds/CREDITS.md`.

    python3 scripts/synth-music.py              # writes assets/sounds/music/{menu,match}.m4a
    python3 scripts/synth-music.py --only menu  # one loop
    python3 scripts/synth-music.py --wav DIR    # also keeps the stereo WAVs in DIR (to audition)

Seamless loops: each loop renders a few seconds past its end, then that tail (reverb, held
notes) is folded back onto its head, so the last sample flows into the first. AAC encoding uses
macOS `afconvert` (128 kbps, stereo, 44.1 kHz), which writes the gapless (priming) info that
iOS decoders honor. Standard library only, deterministic (seeded).
"""

import argparse
import importlib.util
import math
import os
import random
import struct
import subprocess
import tempfile
import wave

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("synth_sfx", os.path.join(HERE, "synth-sfx.py"))
sfx = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(sfx)

SR = sfx.SR
n_of, hz, env, osc, fm, svf, mul, noise = sfx.n_of, sfx.hz, sfx.env, sfx.osc, sfx.fm, sfx.svf, sfx.mul, sfx.noise
OUT_DIR = os.path.join(HERE, "..", "assets", "sounds", "music")
TAIL_SEC = 3.0
PEAK_CAP = 10 ** (-1 / 20)
TARGET_RMS_DB = -17.0


class Track:
    """A stereo accumulator `sec` long plus the fold tail, and a mono reverb send."""

    def __init__(self, sec):
        self.loop_n = n_of(sec)
        n = self.loop_n + n_of(TAIL_SEC)
        self.l = [0.0] * n
        self.r = [0.0] * n
        self.send = [0.0] * n

    def put(self, sig, at, g=1.0, pan=0.0, send=0.0):
        """Adds `sig` at `at` seconds; pan -1 (left) to 1 (right), equal power."""
        start = n_of(at) if at > 0 else 0
        angle = (pan + 1) * math.pi / 4
        gl, gr = g * math.cos(angle) * math.sqrt(2), g * math.sin(angle) * math.sqrt(2)
        end = min(len(self.l), start + len(sig))
        for i in range(start, end):
            v = sig[i - start]
            self.l[i] += v * gl
            self.r[i] += v * gr
            if send:
                self.send[i] += v * g * send

    def render(self, size=0.82, damp=0.4):
        """Reverbs the send into both sides (right a touch later, for width), folds the tail."""
        wet = sfx.reverb(self.send, wet=1.0, size=size, damp=damp)
        offset = n_of(0.011)
        n = len(self.l)
        l = [self.l[i] + wet[i] for i in range(n)]
        r = [self.r[i] + (wet[i - offset] if i >= offset else 0.0) for i in range(n)]
        out_l, out_r = l[: self.loop_n], r[: self.loop_n]
        for i in range(self.loop_n, n):
            out_l[i - self.loop_n] += l[i]
            out_r[i - self.loop_n] += r[i]
        return out_l, out_r


def pad(sec, semis_list, cutoff, attack=0.35, release=0.6, detune=0.1):
    """A soft detuned saw chord with a slow swell and release."""
    total = sec + release
    n = n_of(total)
    voices = [osc(total, hz(s + d), "saw", random.random()) for s in semis_list for d in (-detune, detune)]
    body = [sum(v[i] for v in voices) / len(voices) for i in range(n)]
    body = svf(body, cutoff, 0.6)
    a, hold = n_of(attack), n_of(sec)
    shape = []
    for i in range(n):
        if i < a:
            shape.append(i / a)
        elif i < hold:
            shape.append(1.0)
        else:
            shape.append(math.exp(-(i - hold) / SR / (release / 4)))
    return mul(body, shape)


def bass(sec, semis, decay=0.25, bright=1.2):
    """A round FM bass note."""
    return mul(fm(sec, hz(semis), 1.0, bright, 0.06), env(sec, 0.003, decay))


def kick(rng, punch=1.0):
    body = sfx.sub(0.35, 150, 46, 0.06, 0.13)
    snap = sfx.click(rng, 0.008, 2500)
    return [b + (snap[i] * 0.3 * punch if i < len(snap) else 0.0) for i, b in enumerate(body)]


def hat(rng, decay=0.03, cutoff=8000):
    sec = decay * 4
    return mul(svf(noise(sec, rng), cutoff, 0.9, "hp"), env(sec, 0.0005, decay))


def clap(rng):
    sec = 0.25
    body = mul(svf(noise(sec, rng), 1600, 1.1, "bp"), env(sec, 0.002, 0.07))
    return [v * 1.8 for v in body]


# ---------------------------------------------------------------------------
# The loops. Semitones are from A4 (0).


def menu(rng):
    """Home, setup and the picker: 100 BPM, a calm neon wash (I vi IV V), 16 bars, 38.4 s."""
    beat = 60 / 100
    bar = beat * 4
    bars = 16
    t = Track(bar * bars)
    chords = [  # pad voicing, arp tones, bass root
        ([-12, -5, 0, 4], [0, 4, 7, 12], -24),  # A
        ([-15, -8, -3, 0], [-3, 0, 4, 9], -27),  # F#m
        ([-19, -7, -3, 0], [-7, -3, 0, 5], -31),  # D
        ([-17, -5, -1, 2], [-5, -1, 2, 7], -29),  # E
    ]
    melody = [[12, None, 9, 7], [9, None, 7, 4], [9, 12, None, 14], [11, None, 7, None]]
    arp_order = [0, 1, 2, 3, 2, 1, 2, 3]
    for b in range(bars):
        at = b * bar
        voicing, tones, root = chords[b % 4]
        t.put(pad(bar, voicing, 1100 if b < 8 else 1500), at, 0.32, 0, 0.5)
        for k in range(8):
            note = tones[arp_order[k]] + 12
            accent = 1.0 if k % 2 == 0 else 0.7
            t.put(sfx.pluck(0.4, note, 2.0, 1.6, 0.16, 0.04), at + k * beat / 2, 0.16 * accent,
                  -0.45 if k % 2 else 0.45, 0.35)
        for k in range(4):
            t.put(bass(beat * 0.95, root, 0.3, 0.8), at + k * beat, 0.42 if k == 0 else 0.3)
        if b >= 4:
            t.put(kick(rng, 0.6), at, 0.45)
            t.put(kick(rng, 0.6), at + 2 * beat, 0.35)
            for k in range(4):
                t.put(hat(rng, 0.025), at + k * beat + beat / 2, 0.1, 0.3)
        if b >= 8:
            for k, note in enumerate(melody[b % 4]):
                if note is not None:
                    t.put(sfx.bell(1.2, note, 0.5), at + k * beat, 0.1, -0.2, 0.6)
    return t.render(0.86, 0.45)


def match(rng):
    """The match: 128 BPM, driving four on the floor (vi IV I V), 20 bars, 37.5 s."""
    beat = 60 / 128
    bar = beat * 4
    six = beat / 4
    bars = 20
    t = Track(bar * bars)
    chords = [  # stab voicing, arp tones, bass root
        ([-3, 0, 4, 9], [-3, 0, 4, 9], -27),  # F#m
        ([-7, -3, 0, 5], [-7, -3, 0, 5], -31),  # D
        ([-12, -8, -5, 0, 4], [0, 4, 7, 12], -24),  # A
        ([-5, -1, 2, 7], [-5, -1, 2, 7], -29),  # E
    ]
    arp_order = [0, 1, 2, 3, 2, 3, 1, 2, 0, 2, 3, 1, 3, 2, 1, 3]
    for b in range(bars):
        at = b * bar
        voicing, tones, root = chords[b % 4]
        breakdown = 12 <= b < 14  # two bars without the kick, so the loop breathes
        # A pumping pad: it swells back after every kick.
        p = pad(bar, voicing, 900 if b < 8 else 1300, 0.05, 0.3)
        pump = [1 - 0.75 * math.exp(-((i / SR) % beat) / 0.09) for i in range(len(p))]
        t.put(mul(p, pump), at, 0.16 if not breakdown else 0.26, 0, 0.3)
        for k in range(4):
            if not breakdown:
                t.put(kick(rng), at + k * beat, 0.62)
            # Offbeat bass, the root on the downbeat.
            t.put(bass(six * 1.8, root + 12, 0.1, 1.6), at + k * beat + beat / 2, 0.36)
            if k == 0:
                t.put(bass(beat, root, 0.18, 0.9), at, 0.3)
        if b >= 2:
            for k in range(16):
                accent = 0.11 if k % 4 == 2 else 0.05
                t.put(hat(rng, 0.018 if k % 4 != 2 else 0.04), at + k * six, accent,
                      0.35 if k % 2 else -0.15)
            for k in (1, 3):
                t.put(clap(rng), at + k * beat, 0.3, 0.05, 0.35)
        if b >= 4:
            for k in range(16):
                note = tones[arp_order[k]] + 12
                t.put(sfx.pluck(0.18, note, 2.0, 2.2, 0.07, 0.03), at + k * six,
                      0.13 if k % 4 == 0 else 0.09, -0.5 if (k // 2) % 2 else 0.5, 0.3)
        if b >= 8 and not breakdown:
            stab = sfx.supersaw(0.6, voicing, 500, 4500, 0.08, 0.18)
            t.put(stab, at, 0.22, 0, 0.45)
            t.put(stab, at + 2.5 * beat, 0.14, 0, 0.45)
        if b == bars - 1:
            # A snare run into the loop point.
            for k in range(8, 16):
                t.put(clap(rng), at + k * six, 0.08 + 0.02 * (k - 8), 0, 0.3)
    return t.render(0.8, 0.4)


LOOPS = {"menu": menu, "match": match}


def finish(l, r):
    """Matches loudness by RMS, then caps the peak at -1 dBFS."""
    rms = math.sqrt(sum(v * v for v in l + r) / (2 * len(l))) or 1e-9
    g = 10 ** (TARGET_RMS_DB / 20) / rms
    peak = max(max(abs(v) for v in l), max(abs(v) for v in r)) or 1.0
    g = min(g, PEAK_CAP / peak)
    return [v * g for v in l], [v * g for v in r]


def write_wav(path, l, r):
    clamp = lambda v: int(max(-1.0, min(1.0, v)) * 32767)  # noqa: E731
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<hh", clamp(a), clamp(b)) for a, b in zip(l, r)))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--only", action="append", choices=list(LOOPS), help="render one loop")
    parser.add_argument("--wav", help="also keep the stereo WAVs in this directory")
    args = parser.parse_args()
    os.makedirs(OUT_DIR, exist_ok=True)
    for name in args.only or list(LOOPS):
        random.seed(f"phase:music.{name}")
        rng = random.Random(f"blitz-deck:music.{name}")
        l, r = finish(*LOOPS[name](rng))
        with tempfile.TemporaryDirectory() as tmp:
            wav = os.path.join(args.wav or tmp, f"{name}.wav")
            if args.wav:
                os.makedirs(args.wav, exist_ok=True)
            write_wav(wav, l, r)
            out = os.path.join(OUT_DIR, f"{name}.m4a")
            subprocess.run(
                ["afconvert", "-f", "m4af", "-d", "aac", "-b", "128000", "-s", "0", wav, out],
                check=True,
            )
        print(f"{name:6s} {len(l) / SR:5.2f} s -> {os.path.relpath(out)}")


if __name__ == "__main__":
    main()
