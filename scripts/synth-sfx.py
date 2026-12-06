#!/usr/bin/env python3
"""Renders Blitz Deck's 38 sound effects (spec 0012, AC-18) from code.

Every cue is synthesized here from one shared palette (key of A major, FM plucks, supersaw
stabs, sub thumps, filtered noise, a small room reverb), so the set sounds like one game.
The output is ours, dedicated to the public domain (CC0) in `assets/sounds/CREDITS.md`.

Standard library only (no numpy), deterministic (each cue has its own seed), so the same
script always renders the same files.

    python3 scripts/synth-sfx.py                 # writes assets/sounds/sfx/*.wav
    python3 scripts/synth-sfx.py --only chain.4  # one cue (repeatable flag)
    python3 scripts/synth-sfx.py --preview out.wav  # also writes every cue in one reel

Tune a cue by editing its function below and running the script again. Format (checked by
`credits.test.ts`): WAV, mono, 44.1 kHz, 16 bit; hits at most 1.0 s, stingers at most 2.5 s,
the `bomb.fuse` loop at most 2 s and seamless; peaks at most -1 dBFS.
"""

import argparse
import math
import os
import random
import struct
import wave

SR = 44100
PEAK_CAP = 10 ** (-1 / 20)  # -1 dBFS
OUT_DIR = os.path.join(os.path.dirname(__file__), "..", "assets", "sounds", "sfx")

# ---------------------------------------------------------------------------
# Building blocks. A signal is a plain list of floats at SR.


def n_of(sec):
    return max(1, int(round(sec * SR)))


def hz(semis):
    """Pitch in Hz, `semis` semitones from A4 (440 Hz)."""
    return 440.0 * 2 ** (semis / 12)


def silence(sec):
    return [0.0] * n_of(sec)


def env(sec, attack=0.002, decay=0.1, hold=0.0, curve=1.0):
    """Linear attack, optional hold, then an exponential decay with time constant `decay`."""
    n = n_of(sec)
    a = max(1, n_of(attack))
    h = n_of(hold) if hold > 0 else 0
    out = []
    for i in range(n):
        if i < a:
            v = i / a
        elif i < a + h:
            v = 1.0
        else:
            t = (i - a - h) / SR
            v = math.exp(-t / decay)
        out.append(v**curve)
    return out


def ramp(sec, start, end, shape=1.0):
    """A value moving from `start` to `end` over `sec` (shape > 1 eases in, < 1 eases out)."""
    n = n_of(sec)
    return [start + (end - start) * (i / max(1, n - 1)) ** shape for i in range(n)]


def exp_ramp(sec, start, end):
    """Exponential glide (for pitch and cutoff sweeps)."""
    n = n_of(sec)
    r = math.log(end / start)
    return [start * math.exp(r * i / max(1, n - 1)) for i in range(n)]


def _freqs(freq, n):
    return freq if isinstance(freq, list) else [freq] * n


def _blep(t, dt):
    if t < dt:
        t /= dt
        return t + t - t * t - 1.0
    if t > 1.0 - dt:
        t = (t - 1.0) / dt
        return t * t + t + t + 1.0
    return 0.0


def osc(sec, freq, shape="sine", phase=0.0):
    """Sine, triangle, or band limited (polyBLEP) saw and square. `freq` may be a list."""
    n = n_of(sec)
    f = _freqs(freq, n)
    out = []
    p = phase % 1.0
    tri = 0.0
    for i in range(n):
        dt = min(0.49, f[i % len(f)] / SR)
        if shape == "sine":
            v = math.sin(2 * math.pi * p)
        elif shape == "saw":
            v = 2.0 * p - 1.0 - _blep(p, dt)
        elif shape == "square":
            v = (1.0 if p < 0.5 else -1.0) + _blep(p, dt) - _blep((p + 0.5) % 1.0, dt)
        elif shape == "tri":
            sq = (1.0 if p < 0.5 else -1.0) + _blep(p, dt) - _blep((p + 0.5) % 1.0, dt)
            tri = tri + 4 * dt * sq
            tri *= 0.9995
            v = tri
        else:
            raise ValueError(shape)
        out.append(v)
        p += dt
        if p >= 1.0:
            p -= 1.0
    return out


def fm(sec, freq, ratio=2.0, index=2.0, index_decay=0.08):
    """Two operator FM: a bright attack that mellows (plucks, bells, glass)."""
    n = n_of(sec)
    f = _freqs(freq, n)
    out = []
    pc = pm = 0.0
    for i in range(n):
        t = i / SR
        idx = index * math.exp(-t / index_decay) if index_decay > 0 else index
        fc = f[i % len(f)]
        out.append(math.sin(2 * math.pi * pc + idx * math.sin(2 * math.pi * pm)))
        pc = (pc + fc / SR) % 1.0
        pm = (pm + fc * ratio / SR) % 1.0
    return out


def noise(sec, rng):
    return [rng.uniform(-1.0, 1.0) for _ in range(n_of(sec))]


def svf(x, cutoff, q=0.707, mode="lp"):
    """Zavalishin TPT state variable filter: stable under fast sweeps. `cutoff` may be a list."""
    cut = _freqs(cutoff, len(x))
    k = 1.0 / q
    ic1 = ic2 = 0.0
    out = []
    for i, v0 in enumerate(x):
        fc = min(cut[min(i, len(cut) - 1)], SR * 0.45)
        g = math.tan(math.pi * fc / SR)
        a1 = 1.0 / (1.0 + g * (g + k))
        a2 = g * a1
        a3 = g * a2
        v3 = v0 - ic2
        v1 = a1 * ic1 + a2 * v3
        v2 = ic2 + a2 * ic1 + a3 * v3
        ic1 = 2 * v1 - ic1
        ic2 = 2 * v2 - ic2
        if mode == "lp":
            out.append(v2)
        elif mode == "bp":
            out.append(v1)
        elif mode == "hp":
            out.append(v0 - k * v1 - v2)
        else:
            raise ValueError(mode)
    return out


def mul(x, y):
    n = min(len(x), len(y))
    return [x[i] * y[i] for i in range(n)]


def gain(x, g):
    return [v * g for v in x]


def drive(x, amount=2.0):
    """Soft clip (tanh) for punch and grit."""
    norm = math.tanh(amount)
    return [math.tanh(v * amount) / norm for v in x]


def mix(total_sec, *parts):
    """Lays (signal, at_sec, gain) parts onto one track `total_sec` long."""
    out = silence(total_sec)
    for sig, at, g in parts:
        start = n_of(at) if at > 0 else 0
        for i, v in enumerate(sig):
            j = start + i
            if j >= len(out):
                break
            out[j] += v * g
    return out


def reverb(x, wet=0.25, size=0.8, damp=0.35, tail=0.0):
    """A small Freeverb style room (4 combs, 2 allpasses), mono."""
    x = x + [0.0] * n_of(tail)
    combs = [1116, 1188, 1277, 1356]
    bufs = [[0.0] * d for d in combs]
    idx = [0] * 4
    store = [0.0] * 4
    aps = [556, 341]
    abufs = [[0.0] * d for d in aps]
    aidx = [0] * 2
    out = []
    for v in x:
        acc = 0.0
        for c in range(4):
            b = bufs[c]
            y = b[idx[c]]
            store[c] = y * (1 - damp) + store[c] * damp
            b[idx[c]] = v * 0.015 + store[c] * size
            idx[c] = (idx[c] + 1) % len(b)
            acc += y
        for a in range(2):
            b = abufs[a]
            bo = b[aidx[a]]
            y = -acc + bo
            b[aidx[a]] = acc + bo * 0.5
            aidx[a] = (aidx[a] + 1) % len(b)
            acc = y
        out.append(v * (1 - wet) + acc * wet * 3.0)
    return out


def pluck(sec, semis, ratio=2.0, index=2.5, decay=0.12, index_decay=0.05):
    """The core tonal hit: a short FM pluck."""
    return mul(fm(sec, hz(semis), ratio, index, index_decay), env(sec, 0.002, decay))


def bell(sec, semis, decay=0.4):
    """Glassy inharmonic bell (ratio 3.5)."""
    return mul(fm(sec, hz(semis), 3.5, 3.0, 0.15), env(sec, 0.001, decay))


def supersaw(sec, semis_list, cut_from, cut_to, sweep, decay, detune=0.12, q=0.9):
    """A detuned saw chord through a sweeping low pass: the modern stab."""
    voices = []
    for s in semis_list:
        for d in (-detune, 0.0, detune):
            voices.append(osc(sec, hz(s + d), "saw", phase=random.random()))
    n = n_of(sec)
    body = [sum(v[i] for v in voices) / len(voices) for i in range(n)]
    cut = exp_ramp(sweep, cut_from, cut_to) + [cut_to] * max(0, n - n_of(sweep))
    return mul(svf(body, cut, q), env(sec, 0.004, decay))


def sub(sec, f_from=120.0, f_to=45.0, glide=0.08, decay=0.15):
    """A sub thump: a sine that drops in pitch."""
    f = exp_ramp(glide, f_from, f_to) + [f_to] * max(0, n_of(sec) - n_of(glide))
    return mul(osc(sec, f), env(sec, 0.001, decay))


def click(rng, sec=0.012, cutoff=3000.0, q=0.8):
    """A short noise transient (the attack of a hit)."""
    return mul(svf(noise(sec, rng), cutoff, q, "hp"), env(sec, 0.0005, sec / 4))


def whoosh(rng, sec, f_from, f_to, q=1.2, attack=0.04, decay=0.1):
    """Band passed noise sweeping between two frequencies."""
    cut = exp_ramp(sec, f_from, f_to)
    return mul(svf(noise(sec, rng), cut, q, "bp"), env(sec, attack, decay))


# ---------------------------------------------------------------------------
# The cues. Each returns (signal, kind, trim_db). Kind sets the length cap and the edge fades;
# trim sets loudness against the others (0 is a normal hit, quieter UI cues go negative).

A4, B4, Cs5, D5, E5, Fs5, Gs5 = 0, 2, 4, 5, 7, 9, 11
A5, Cs6, E6, A6 = 12, 16, 19, 24


def cue_deal(rng):
    flicks = [(click(rng, 0.03, 2500 + 400 * k, 1.5), 0.045 * k, 0.8 - 0.06 * k) for k in range(8)]
    air = (whoosh(rng, 0.45, 800, 5000, 0.9, 0.1, 0.15), 0.0, 0.35)
    tone = (pluck(0.3, A5, 2.0, 1.2, 0.08), 0.33, 0.25)
    return mix(0.7, *flicks, air, tone), "hit", 0


def cue_card_play(rng):
    snap = click(rng, 0.015, 1800, 0.7)
    body = pluck(0.25, A5, 2.0, 2.2, 0.07, 0.03)
    thump = sub(0.12, 160, 70, 0.04, 0.04)
    return mix(0.3, (snap, 0, 0.9), (body, 0.002, 0.55), (thump, 0, 0.7)), "hit", 0


def cue_chain(rng, notes, sec):
    parts = []
    for k, s in enumerate(notes):
        parts.append((pluck(0.5, s, 2.0, 2.8, 0.18, 0.06), 0.055 * k, 0.6))
        parts.append((bell(0.6, s + 12, 0.25), 0.055 * k, 0.18))
    parts.append((sub(0.2, 140, 60, 0.05, 0.08), 0, 0.5))
    return reverb(mix(sec, *parts), wet=0.28, size=0.78), "stinger", 1


def cue_chain2(rng):
    return cue_chain(rng, [A4, E5], 0.9)


def cue_chain3(rng):
    return cue_chain(rng, [A4, Cs5, E5], 1.1)


def cue_chain4(rng):
    stab = supersaw(1.4, [A4 - 12, A4, Cs5, E5, A5], 400, 7000, 0.12, 0.35)
    riser = whoosh(rng, 0.5, 1500, 9000, 1.0, 0.01, 0.15)
    sparkle = [(bell(0.5, s, 0.2), 0.08 + 0.05 * k, 0.15) for k, s in enumerate([A5, Cs6, E6, A6])]
    body = mix(
        1.8,
        (stab, 0, 0.8),
        (sub(0.4, 110, 42, 0.1, 0.2), 0, 0.9),
        (click(rng, 0.02, 2500), 0, 0.6),
        (riser, 0, 0.3),
        *sparkle,
    )
    return reverb(drive(body, 1.4), wet=0.3, size=0.82), "stinger", 2


def cue_card_draw(rng):
    swish = whoosh(rng, 0.2, 5000, 1400, 1.0, 0.03, 0.05)
    return mix(0.25, (swish, 0, 1.0), (click(rng, 0.008, 4000), 0.02, 0.3)), "hit", -2


def cue_wild_color(rng):
    parts = [(bell(0.45, s, 0.22), 0.04 * k, 0.4) for k, s in enumerate([E5, Gs5, B4 + 12, E6])]
    shimmer = whoosh(rng, 0.5, 2000, 10000, 2.0, 0.05, 0.15)
    return reverb(mix(0.75, *parts, (shimmer, 0, 0.2)), 0.3, 0.75), "hit", 0


def cue_reverse(rng):
    up = mul(osc(0.16, exp_ramp(0.16, 300, 1100), "tri"), env(0.16, 0.01, 0.08))
    down = mul(osc(0.18, exp_ramp(0.18, 1100, 280), "tri"), env(0.18, 0.01, 0.09))
    air = whoosh(rng, 0.35, 600, 3000, 1.5, 0.05, 0.1)
    return reverb(mix(0.5, (up, 0, 0.7), (down, 0.15, 0.7), (air, 0, 0.25)), 0.2), "hit", -1


def cue_skip(rng):
    a = svf(mul(osc(0.09, hz(E5), "square"), env(0.09, 0.002, 0.04)), 2500)
    b = svf(mul(osc(0.12, hz(A4), "square"), env(0.12, 0.002, 0.05)), 1800)
    return mix(0.3, (a, 0, 0.6), (b, 0.09, 0.6), (click(rng, 0.01, 2500), 0, 0.3)), "hit", -2


def cue_turn_you(rng):
    a = pluck(0.5, E5, 1.0, 1.5, 0.18, 0.1)
    b = pluck(0.6, A5, 1.0, 1.5, 0.22, 0.1)
    return reverb(mix(0.7, (a, 0, 0.6), (b, 0.1, 0.6)), 0.25), "hit", -2


def cue_reshuffle(rng):
    parts = []
    t = 0.0
    for k in range(16):
        parts.append((click(rng, 0.025, 2200 + rng.uniform(-300, 600), 1.4), t, 0.6))
        t += 0.05 * (0.93**k)
    bed = whoosh(rng, 0.6, 1200, 4500, 0.8, 0.15, 0.2)
    return mix(0.8, *parts, (bed, 0, 0.35)), "hit", -1


def cue_penalty_stack(rng):
    thock = lambda s: mul(fm(0.15, hz(s), 1.41, 2.0, 0.02), env(0.15, 0.001, 0.04))  # noqa: E731
    return (
        mix(0.3, (thock(-12), 0, 0.7), (thock(-9), 0.08, 0.7), (click(rng, 0.01, 1500), 0, 0.4)),
        "hit",
        0,
    )


def cue_penalty_bounce(rng):
    boing = mul(osc(0.35, exp_ramp(0.12, 250, 900) + [900] * n_of(0.23)), env(0.35, 0.002, 0.12))
    ring = mul(fm(0.35, 900, 2.76, 2.0, 0.1), env(0.35, 0.002, 0.1))
    return reverb(mix(0.45, (boing, 0, 0.6), (ring, 0.02, 0.25)), 0.2), "hit", 0


def cue_penalty_hit(rng):
    grit = svf(mul(osc(0.3, exp_ramp(0.3, 110, 55), "saw"), env(0.3, 0.001, 0.08)), 700)
    crack = svf(mul(noise(0.12, rng), env(0.12, 0.0005, 0.03)), 2500)
    body = mix(0.55, (sub(0.45, 120, 38, 0.12, 0.15), 0, 1.0), (grit, 0, 0.6), (crack, 0, 0.6))
    return drive(body, 2.2), "hit", 1


def cue_shield_down(rng):
    grains = []
    for _ in range(26):
        f = rng.uniform(3000, 9000)
        g = mul(svf(noise(0.04, rng), f, 6.0, "bp"), env(0.04, 0.0005, 0.012))
        grains.append((g, rng.uniform(0, 0.25) ** 1.5, rng.uniform(0.3, 0.8)))
    fall = mul(osc(0.4, exp_ramp(0.4, 1300, 350), "tri"), env(0.4, 0.005, 0.15))
    return reverb(mix(0.65, *grains, (fall, 0, 0.35)), 0.25), "hit", 0


def cue_blitz_call(rng):
    stab = supersaw(1.6, [A4 - 12, A4, Cs5, E5, B4 + 12], 600, 9000, 0.06, 0.4, 0.15)
    arp = [(pluck(0.35, s, 2.0, 2.0, 0.1), 0.12 + 0.07 * k, 0.3) for k, s in enumerate([A5, Cs6, E6, A6])]
    body = mix(
        2.0,
        (stab, 0, 0.75),
        (sub(0.5, 130, 40, 0.12, 0.25), 0, 1.0),
        (click(rng, 0.03, 2000, 0.6), 0, 0.8),
        (whoosh(rng, 0.8, 9000, 1500, 0.9, 0.005, 0.3), 0, 0.25),
        *arp,
    )
    return reverb(drive(body, 1.6), wet=0.3, size=0.84), "stinger", 2


def cue_blitz_miss(rng):
    # Down a half step (B flat 3 to A3): the "nope".
    a = svf(mul(osc(0.18, hz(-11), "square"), env(0.18, 0.003, 0.1)), 1200)
    b = svf(mul(osc(0.28, hz(-12), "square"), env(0.28, 0.003, 0.12)), 900)
    return drive(mix(0.5, (a, 0, 0.6), (b, 0.15, 0.7)), 1.5), "hit", -1


def cue_power_armed(rng):
    rise = svf(osc(0.5, exp_ramp(0.5, hz(-24), hz(-12)), "saw"), exp_ramp(0.5, 300, 4000), 3.0)
    rise = mul(rise, ramp(0.5, 0.2, 1.0, 1.5))
    ping = bell(0.4, A6, 0.15)
    return reverb(mix(0.85, (rise, 0, 0.6), (ping, 0.45, 0.45)), 0.25), "hit", 0


def cue_power_freeze(rng):
    bells = [(bell(1.2, s, 0.5), 0.03 * k, 0.3) for k, s in enumerate([E6, A6 - 1, A6 + 2, Cs6 + 12])]
    crackle = []
    for _ in range(30):
        g = mul(svf(noise(0.02, rng), rng.uniform(5000, 11000), 4.0, "bp"), env(0.02, 0.0005, 0.006))
        crackle.append((g, rng.uniform(0, 0.6), rng.uniform(0.2, 0.6)))
    body = mix(1.6, *bells, *crackle, (sub(0.3, 90, 50, 0.1, 0.15), 0, 0.5))
    return reverb(body, wet=0.4, size=0.86, damp=0.2), "stinger", 1


def cue_power_wildfire(rng):
    roar = svf(noise(1.3, rng), exp_ramp(0.25, 300, 6000) + exp_ramp(1.05, 6000, 400), 0.8)
    roar = mul(roar, env(1.3, 0.05, 0.4))
    rumble = svf(mul(osc(1.0, exp_ramp(1.0, 70, 45), "saw"), env(1.0, 0.02, 0.35)), 500)
    pops = []
    for _ in range(18):
        g = mul(svf(noise(0.015, rng), rng.uniform(1500, 5000), 2.0, "bp"), env(0.015, 0.0005, 0.004))
        pops.append((g, rng.uniform(0.05, 1.0), rng.uniform(0.4, 1.0)))
    body = mix(1.5, (roar, 0, 0.7), (rumble, 0, 0.6), *pops, (click(rng, 0.03, 1200), 0, 0.6))
    return reverb(drive(body, 1.8), 0.25), "stinger", 1


def cue_power_steal(rng):
    swipe = whoosh(rng, 0.3, 800, 7000, 1.3, 0.02, 0.08)
    zip_ = mul(osc(0.22, exp_ramp(0.22, 400, 1700), "tri"), env(0.22, 0.005, 0.1))
    grab = pluck(0.5, E5, 2.0, 3.0, 0.15, 0.05)
    body = mix(1.0, (swipe, 0, 0.5), (zip_, 0.03, 0.5), (grab, 0.24, 0.6), (sub(0.2, 150, 60, 0.05, 0.08), 0.24, 0.6))
    return reverb(body, 0.25), "stinger", 1


def cue_power_shield(rng):
    pad = supersaw(1.2, [A4, E5, A5], 300, 3000, 0.4, 0.5, 0.2, 1.4)
    pad = mul(pad, [0.85 + 0.15 * math.sin(2 * math.pi * 9 * i / SR) for i in range(len(pad))])
    top = bell(1.0, Cs6 + 12, 0.4)
    body = mix(1.4, (pad, 0, 0.7), (top, 0.15, 0.3), (sub(0.3, 100, 55, 0.1, 0.15), 0, 0.5))
    return reverb(body, 0.35, 0.84), "stinger", 1


def cue_slam_ready(rng):
    return mix(0.3, (bell(0.15, A6, 0.05), 0, 0.5), (bell(0.15, A6, 0.05), 0.08, 0.5)), "hit", -3


def cue_slam_win(rng):
    stab = supersaw(0.8, [A4 - 12, E5 - 12, A4], 800, 5000, 0.05, 0.2, 0.1)
    body = mix(
        1.2,
        (sub(0.5, 140, 38, 0.1, 0.18), 0, 1.0),
        (click(rng, 0.03, 1500, 0.6), 0, 1.0),
        (stab, 0.005, 0.6),
        (whoosh(rng, 0.25, 5000, 800, 0.8, 0.003, 0.08), 0, 0.4),
    )
    return reverb(drive(body, 2.0), 0.22, 0.8), "stinger", 2


def cue_slam_thud(rng):
    body = svf(mix(0.35, (sub(0.3, 100, 45, 0.06, 0.08), 0, 1.0), (click(rng, 0.02, 400), 0, 0.5)), 900)
    return body, "hit", -1


def cue_clock_buzzer(rng):
    tone = svf(mix(0.55, *[(osc(0.55, hz(-12 + d), "saw"), 0, 0.33) for d in (-0.1, 0, 0.1)]), 1600, 1.5)
    trem = [0.6 + 0.4 * (1 if (i // 2205) % 2 == 0 else 0) for i in range(len(tone))]
    return drive(mul(mul(tone, trem), env(0.55, 0.003, 0.25, 0.25)), 1.6), "hit", -1


def cue_clock_kept(rng):
    return mix(0.35, (pluck(0.3, Cs5, 1.0, 1.2, 0.1), 0, 0.6), (pluck(0.3, A4, 1.0, 1.2, 0.12), 0.07, 0.6)), "hit", -3


def cue_clock_tick(rng):
    pip = mul(osc(0.03, 2000), env(0.03, 0.0005, 0.008))
    return mix(0.06, (click(rng, 0.006, 5000), 0, 0.6), (pip, 0, 0.5)), "hit", -6


def cue_bomb_lit(rng):
    strike = mul(svf(noise(0.08, rng), 3500, 1.0, "bp"), env(0.08, 0.001, 0.02))
    flare = mul(svf(noise(0.6, rng), exp_ramp(0.6, 1500, 7000), 0.9, "bp"), env(0.6, 0.02, 0.3))
    whump = sub(0.3, 90, 50, 0.08, 0.12)
    return mix(0.75, (strike, 0, 0.8), (flare, 0.04, 0.6), (whump, 0.03, 0.6)), "hit", 0


def cue_bomb_fuse(rng):
    """A seamless sizzle: the tail past the loop length is crossfaded into the head."""
    loop, xf = 1.6, 0.25
    total = loop + xf
    hiss = svf(noise(total, rng), 6500, 0.7, "bp")
    lfo = [0.75 + 0.25 * math.sin(2 * math.pi * (5 / loop) * i / SR) for i in range(n_of(total))]
    hiss = mul(hiss, lfo)
    pops = []
    for _ in range(40):
        g = mul(svf(noise(0.01, rng), rng.uniform(2000, 6000), 3.0, "bp"), env(0.01, 0.0005, 0.003))
        pops.append((g, rng.uniform(0, total - 0.02), rng.uniform(0.5, 1.2)))
    sig = mix(total, (hiss, 0, 0.6), *pops)
    n, x = n_of(loop), n_of(xf)
    out = sig[:n]
    for i in range(x):
        w = i / x
        out[i] = sig[i] * math.sqrt(w) + sig[n + i] * math.sqrt(1 - w)
    return out, "loop", -4


def cue_bomb_pass(rng):
    return mix(0.35, (whoosh(rng, 0.3, 1200, 4000, 1.1, 0.06, 0.07), 0, 1.0)), "hit", -2


def cue_bomb_tick(rng):
    pip = mul(osc(0.05, 1000, "square"), env(0.05, 0.0005, 0.012))
    return mix(0.08, (click(rng, 0.006, 3000), 0, 0.5), (svf(pip, 3000), 0, 0.5)), "hit", -4


def cue_bomb_blast(rng):
    boom = sub(1.2, 90, 28, 0.3, 0.4)
    debris = svf(noise(2.0, rng), exp_ramp(2.0, 5000, 150), 0.7)
    debris = mul(debris, env(2.0, 0.003, 0.45))
    crack = svf(mul(noise(0.1, rng), env(0.1, 0.0005, 0.02)), 1800, 0.7, "hp")
    body = mix(2.2, (boom, 0, 1.0), (debris, 0, 0.8), (crack, 0, 0.9))
    return reverb(drive(body, 2.5), 0.25, 0.85), "stinger", 2


def cue_match_win(rng):
    one = supersaw(0.5, [D5 - 12, D5, Fs5, A5], 900, 6000, 0.05, 0.25)
    two = supersaw(1.4, [E5 - 12, E5, Gs5, B4 + 12], 900, 7000, 0.05, 0.3)
    three = supersaw(1.4, [A4 - 12, A4, Cs5, E5, A5], 1000, 9000, 0.08, 0.55)
    arp = [(pluck(0.3, s, 2.0, 2.0, 0.1), 0.6 + 0.06 * k, 0.25) for k, s in enumerate([A5, Cs6, E6, A6, Cs6 + 12])]
    body = mix(
        2.4,
        (one, 0, 0.6),
        (two, 0.22, 0.6),
        (three, 0.5, 0.75),
        (sub(0.5, 110, 42, 0.1, 0.25), 0.5, 0.9),
        *arp,
    )
    return reverb(drive(body, 1.3), 0.32, 0.86), "stinger", 1


def cue_match_lose(rng):
    notes = [E5, D5, Cs5, A4]
    parts = [(pluck(0.9, s, 1.0, 1.0, 0.4, 0.2), 0.2 * k, 0.5) for k, s in enumerate(notes)]
    # A soft D minor pad under a falling line: a sigh, not a taunt.
    pad = supersaw(1.8, [-7, -4, A4], 400, 900, 0.5, 0.6, 0.15)
    return reverb(mix(2.2, *parts, (pad, 0.6, 0.4)), 0.35, 0.85), "stinger", 0


def cue_ui_tap(rng):
    pip = mul(osc(0.025, 1800), env(0.025, 0.0005, 0.006))
    return mix(0.04, (click(rng, 0.004, 4000), 0, 0.5), (pip, 0, 0.6)), "hit", -8


def cue_ui_go(rng):
    a = pluck(0.25, A5, 2.0, 2.0, 0.07)
    b = pluck(0.35, E6, 2.0, 2.0, 0.12)
    body = mix(0.45, (a, 0, 0.6), (b, 0.06, 0.6), (sub(0.15, 150, 70, 0.04, 0.05), 0, 0.5))
    return reverb(body, 0.15), "hit", -2


def cue_tutorial_step(rng):
    # Spec 0013 AC-17: a soft two note rise, a fourth up, done in well under 250 ms.
    a = mul(bell(0.12, E6, 0.05), env(0.12, 0.004, 0.05))
    b = mul(bell(0.16, A6, 0.07), env(0.16, 0.004, 0.07))
    body = mix(0.22, (a, 0, 0.55), (b, 0.07, 0.6))
    return reverb(body, 0.12), "hit", -8


def cue_progress_level_up(rng):
    # Spec 0015 AC-9: a quick rising A major run into a bright chord, brighter than a chain
    # stinger and gentler than the match win, since it can play twice in one reveal.
    run = [(pluck(0.28, s, 2.0, 2.2, 0.09), 0.05 * k, 0.45) for k, s in enumerate([A5, Cs6, E6, A6])]
    chord = supersaw(1.1, [A4, Cs5, E5, A5], 1200, 8000, 0.06, 0.45)
    top = bell(0.9, A6 + 4, 0.35)
    body = mix(
        1.4,
        *run,
        (chord, 0.2, 0.55),
        (top, 0.22, 0.3),
        (sub(0.3, 130, 55, 0.06, 0.12), 0.2, 0.6),
    )
    return reverb(body, 0.28, 0.82), "stinger", -1


def cue_progress_unlock(rng):
    # Spec 0015 AC-9: a sparkle as an unlock card lands, a soft air swell under two bells.
    air = whoosh(rng, 0.35, 1200, 7000, 1.0, 0.12, 0.15)
    a = bell(0.4, E6, 0.18)
    b = bell(0.55, A6 + 2, 0.25)
    body = mix(0.7, (air, 0, 0.35), (a, 0.08, 0.55), (b, 0.16, 0.5))
    return reverb(body, 0.25, 0.75), "hit", -5


CUES = {
    "deal": cue_deal,
    "card.play": cue_card_play,
    "chain.2": cue_chain2,
    "chain.3": cue_chain3,
    "chain.4": cue_chain4,
    "card.draw": cue_card_draw,
    "wild.color": cue_wild_color,
    "reverse": cue_reverse,
    "skip": cue_skip,
    "turn.you": cue_turn_you,
    "reshuffle": cue_reshuffle,
    "penalty.stack": cue_penalty_stack,
    "penalty.bounce": cue_penalty_bounce,
    "penalty.hit": cue_penalty_hit,
    "shield.down": cue_shield_down,
    "blitz.call": cue_blitz_call,
    "blitz.miss": cue_blitz_miss,
    "power.armed": cue_power_armed,
    "power.freeze": cue_power_freeze,
    "power.wildfire": cue_power_wildfire,
    "power.steal": cue_power_steal,
    "power.shield": cue_power_shield,
    "slam.ready": cue_slam_ready,
    "slam.win": cue_slam_win,
    "slam.thud": cue_slam_thud,
    "clock.buzzer": cue_clock_buzzer,
    "clock.kept": cue_clock_kept,
    "clock.tick": cue_clock_tick,
    "bomb.lit": cue_bomb_lit,
    "bomb.fuse": cue_bomb_fuse,
    "bomb.pass": cue_bomb_pass,
    "bomb.tick": cue_bomb_tick,
    "bomb.blast": cue_bomb_blast,
    "match.win": cue_match_win,
    "match.lose": cue_match_lose,
    "ui.tap": cue_ui_tap,
    "ui.go": cue_ui_go,
    "tutorial.step": cue_tutorial_step,
    "progress.levelUp": cue_progress_level_up,
    "progress.unlock": cue_progress_unlock,
}

CAPS = {"hit": 1.0, "stinger": 2.5, "loop": 2.0}

# ---------------------------------------------------------------------------
# Finishing: trim to the cap, fade the edges, match loudness, cap the peak, write.

TARGET_DB = -14.0  # loudest 50 ms window, before the cue's trim


def finish(sig, kind, trim_db):
    cap = n_of(CAPS[kind])
    sig = sig[:cap]
    if kind != "loop":
        # Drop the silent tail, then fade both edges so nothing clicks.
        last = max((i for i, v in enumerate(sig) if abs(v) > 1e-4), default=len(sig) - 1)
        sig = sig[: min(len(sig), last + n_of(0.01))]
        fin, fout = n_of(0.001), min(n_of(0.03), len(sig) // 3)
        for i in range(fin):
            sig[i] *= i / fin
        for i in range(fout):
            sig[-1 - i] *= i / fout
    win = n_of(0.05)
    loud = 1e-9
    for s in range(0, max(1, len(sig) - win), win // 2):
        chunk = sig[s : s + win]
        loud = max(loud, math.sqrt(sum(v * v for v in chunk) / len(chunk)))
    g = 10 ** ((TARGET_DB + trim_db) / 20) / loud
    peak = max(abs(v) for v in sig) or 1.0
    g = min(g, PEAK_CAP / peak)
    return [v * g for v in sig]


def write(path, sig):
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(max(-1.0, min(1.0, v)) * 32767)) for v in sig))


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--only", action="append", help="render just this cue id (repeatable)")
    parser.add_argument("--preview", help="also write every rendered cue into one reel here")
    args = parser.parse_args()
    ids = args.only or list(CUES)
    reel = []
    os.makedirs(OUT_DIR, exist_ok=True)
    for cue_id in ids:
        random.seed(f"phase:{cue_id}")
        rng = random.Random(f"blitz-deck:{cue_id}")
        sig, kind, trim = CUES[cue_id](rng)
        out = finish(sig, kind, trim)
        write(os.path.join(OUT_DIR, f"{cue_id}.wav"), out)
        print(f"{cue_id:16s} {kind:8s} {len(out) / SR:5.2f} s")
        reel += out + silence(0.5)
    if args.preview:
        write(args.preview, reel)
        print(f"preview reel: {args.preview}")


if __name__ == "__main__":
    main()
