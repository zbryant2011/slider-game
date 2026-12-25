#!/usr/bin/env python3
"""
Loot Lane — Synthwave / Outrun Main Highway Loop Generator
----------------------------------------------------------
Synthesizes and masters a seamlessly looping 32-bar (64.000s @ 120 BPM)
stereo Synthwave / Outrun backing track in A Minor using NumPy + SciPy DSP.

Usage:
  /usr/bin/python3 scripts/generate-highway-bgm.py

Outputs:
  - /tmp/highway_outrun_loop.wav (uncompressed 24-bit/16-bit master)
  - src/assets/audio/highway_outrun_loop.mp3 (web-ready stereo loop)
"""

from __future__ import annotations

import math
import os
import subprocess
import wave
from pathlib import Path
from typing import Sequence

import numpy as np
from scipy import signal

# ==================== GLOBAL TIMING ====================
SR = 44100
BPM = 120.0
BEAT_SEC = 60.0 / BPM          # 0.500 s
STEP_SEC = BEAT_SEC / 4.0      # 0.125 s (16th note)
BAR_SEC = BEAT_SEC * 4.0       # 2.000 s
NUM_BARS = 32
LOOP_SEC = NUM_BARS * BAR_SEC  # 64.000 s
LOOP_SAMPLES = int(round(LOOP_SEC * SR))  # 2,822,400 samples exact

RNG = np.random.default_rng(19860814)


# ==================== MUSICAL HELPERS ====================
NOTE_OFFSETS = {
    'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3,
    'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8,
    'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11,
}


def note_to_midi(name: str) -> int:
    if len(name) >= 2 and name[1] in ('#', 'b'):
        pitch, octave = name[:2], int(name[2:])
    else:
        pitch, octave = name[:1], int(name[1:])
    return 12 * (octave + 1) + NOTE_OFFSETS[pitch]


def midi_to_hz(midi: float) -> float:
    return 440.0 * (2.0 ** ((midi - 69.0) / 12.0))


def add_wrapped(buf: np.ndarray, start_sample: int, clip: np.ndarray) -> None:
    """Adds a mono or stereo clip into a loop buffer with circular wrap-around."""
    n = clip.shape[0]
    if n == 0:
        return
    start = start_sample % LOOP_SAMPLES
    end = start + n
    if end <= LOOP_SAMPLES:
        buf[start:end] += clip
    else:
        first = LOOP_SAMPLES - start
        buf[start:] += clip[:first]
        rem = n - first
        if rem <= LOOP_SAMPLES:
            buf[:rem] += clip[first:]
        else:
            # Handle clips longer than one full loop just in case
            offset = first
            while offset < n:
                chunk = min(LOOP_SAMPLES, n - offset)
                buf[:chunk] += clip[offset:offset + chunk]
                offset += chunk


def pan_stereo(mono: np.ndarray, pan: float) -> np.ndarray:
    """Constant-power stereo panning (-1.0 left .. +1.0 right)."""
    angle = (np.clip(pan, -1.0, 1.0) + 1.0) * (math.pi / 4.0)
    return np.column_stack((mono * math.cos(angle), mono * math.sin(angle)))


# ==================== BAND-LIMITED OSCILLATORS ====================
def _poly_blep(phase: np.ndarray, dt: np.ndarray) -> np.ndarray:
    blep = np.zeros_like(phase)
    m1 = phase < dt
    if np.any(m1):
        t = phase[m1] / dt[m1]
        blep[m1] = t + t - t * t - 1.0
    m2 = phase > (1.0 - dt)
    if np.any(m2):
        t = (phase[m2] - 1.0) / dt[m2]
        blep[m2] = t * t + t + t + 1.0
    return blep


def osc_saw(freq: np.ndarray | float, n: int, phase0: float = 0.0) -> np.ndarray:
    f = np.full(n, float(freq), dtype=np.float64) if np.isscalar(freq) else np.asarray(freq, dtype=np.float64)
    dt = np.clip(f / SR, 1e-6, 0.45)
    phase = (phase0 + np.cumsum(dt)) % 1.0
    y = 2.0 * phase - 1.0
    y -= _poly_blep(phase, dt)
    return y


def osc_pulse(freq: np.ndarray | float, n: int, pw: np.ndarray | float = 0.5, phase0: float = 0.0) -> np.ndarray:
    f = np.full(n, float(freq), dtype=np.float64) if np.isscalar(freq) else np.asarray(freq, dtype=np.float64)
    dt = np.clip(f / SR, 1e-6, 0.45)
    phase = (phase0 + np.cumsum(dt)) % 1.0
    pw_arr = np.full(n, float(pw), dtype=np.float64) if np.isscalar(pw) else np.asarray(pw, dtype=np.float64)
    y = np.where(phase < pw_arr, 1.0, -1.0)
    y += _poly_blep(phase, dt)
    y -= _poly_blep((phase - pw_arr) % 1.0, dt)
    return y


def osc_sine(freq: np.ndarray | float, n: int, phase0: float = 0.0) -> np.ndarray:
    f = np.full(n, float(freq), dtype=np.float64) if np.isscalar(freq) else np.asarray(freq, dtype=np.float64)
    phase = phase0 + np.cumsum(2.0 * math.pi * f / SR)
    return np.sin(phase)


def osc_triangle(freq: np.ndarray | float, n: int, phase0: float = 0.0) -> np.ndarray:
    f = np.full(n, float(freq), dtype=np.float64) if np.isscalar(freq) else np.asarray(freq, dtype=np.float64)
    phase = (phase0 + np.cumsum(f / SR)) % 1.0
    return 2.0 * np.abs(2.0 * phase - 1.0) - 1.0


# ==================== FILTERS & ENVELOPES ====================
def adsr_env(n: int, a: float, d: float, s: float, r: float, gate_sec: float) -> np.ndarray:
    t = np.arange(n, dtype=np.float64) / SR
    env = np.zeros(n, dtype=np.float64)
    a_end = max(1e-4, a)
    d_end = a_end + max(1e-4, d)

    # Attack
    m_a = t < a_end
    env[m_a] = t[m_a] / a_end

    # Decay
    m_d = (t >= a_end) & (t < d_end)
    env[m_d] = 1.0 - (1.0 - s) * ((t[m_d] - a_end) / max(1e-4, d))

    # Sustain
    m_s = (t >= d_end) & (t < gate_sec)
    env[m_s] = s

    # Release
    m_r = t >= gate_sec
    if np.any(m_r):
        # Level at gate_sec
        if gate_sec < a_end:
            level_at_rel = gate_sec / a_end
        elif gate_sec < d_end:
            level_at_rel = 1.0 - (1.0 - s) * ((gate_sec - a_end) / max(1e-4, d))
        else:
            level_at_rel = s
        rel_t = (t[m_r] - gate_sec) / max(1e-4, r)
        env[m_r] = level_at_rel * np.exp(-4.5 * np.maximum(0.0, rel_t))
        env[m_r] *= np.clip(1.0 - rel_t / 1.4, 0.0, 1.0)

    return env


def resonant_lpf_env(
    x: np.ndarray,
    cutoff_hz: np.ndarray,
    q: float = 1.4,
    stages: int = 1,
    block_size: int = 64,
) -> np.ndarray:
    """Block-rate time-varying RBJ low-pass filter with continuous state across blocks."""
    out = x.astype(np.float64, copy=True)
    n = out.shape[0]
    for _ in range(stages):
        y = np.empty_like(out)
        zi = np.zeros(2, dtype=np.float64)
        for i in range(0, n, block_size):
            j = min(n, i + block_size)
            fc = float(np.clip(cutoff_hz[min(i + block_size // 2, n - 1)], 40.0, 18500.0))
            w0 = 2.0 * math.pi * fc / SR
            cos_w0 = math.cos(w0)
            alpha = math.sin(w0) / (2.0 * q)
            b0 = (1.0 - cos_w0) * 0.5
            b1 = 1.0 - cos_w0
            b2 = (1.0 - cos_w0) * 0.5
            a0 = 1.0 + alpha
            a1 = -2.0 * cos_w0
            a2 = 1.0 - alpha
            b = np.array([b0 / a0, b1 / a0, b2 / a0], dtype=np.float64)
            a = np.array([1.0, a1 / a0, a2 / a0], dtype=np.float64)
            y[i:j], zi = signal.lfilter(b, a, out[i:j], zi=zi)
        out = y
    return out


def butter_filter(x: np.ndarray, cutoff: float | tuple[float, float], btype: str, order: int = 2) -> np.ndarray:
    sos = signal.butter(order, cutoff, btype=btype, fs=SR, output='sos')
    if x.ndim == 1:
        return signal.sosfilt(sos, x)
    return np.column_stack((signal.sosfilt(sos, x[:, 0]), signal.sosfilt(sos, x[:, 1])))


def circular_apply(stereo: np.ndarray, fn) -> np.ndarray:
    """Runs a causal stereo effect on 2x concatenated loop and returns the seamless 2nd pass."""
    doubled = np.vstack((stereo, stereo))
    processed = fn(doubled)
    return processed[LOOP_SAMPLES:2 * LOOP_SAMPLES]


# ==================== STEREO EFFECTS ====================
def stereo_bbd_chorus(
    stereo: np.ndarray,
    rate_hz: float = 0.25,     # Exact integer cycles in 64s (16 cycles)
    depth_ms: float = 3.2,
    base_ms: float = 11.0,
    wet: float = 0.55,
) -> np.ndarray:
    """Lush Juno-106 style dual-phase stereo BBD chorus (loop-phase locked)."""
    n = stereo.shape[0]
    idx = np.arange(n, dtype=np.float64)
    lfo_l = np.sin(2.0 * math.pi * rate_hz * (idx / SR))
    lfo_r = np.sin(2.0 * math.pi * rate_hz * (idx / SR) + math.pi * 0.72)

    delay_l = (base_ms + depth_ms * lfo_l) * (SR / 1000.0)
    delay_r = (base_ms + 1.8 + depth_ms * lfo_r) * (SR / 1000.0)

    src_l = (idx - delay_l) % n
    src_r = (idx - delay_r) % n

    # Linear interpolation with circular wrap
    i0_l = np.floor(src_l).astype(np.int64)
    f_l = src_l - i0_l
    wet_l = stereo[i0_l, 0] * (1.0 - f_l) + stereo[(i0_l + 1) % n, 0] * f_l

    i0_r = np.floor(src_r).astype(np.int64)
    f_r = src_r - i0_r
    wet_r = stereo[i0_r, 1] * (1.0 - f_r) + stereo[(i0_r + 1) % n, 1] * f_r

    # Subtle BBD darkening on wet signal
    wet_sig = butter_filter(np.column_stack((wet_l, wet_r)), 7200.0, 'lowpass', order=2)
    return stereo * (1.0 - 0.25 * wet) + wet_sig * wet


def ping_pong_delay(
    stereo: np.ndarray,
    delay_l_sec: float = 0.375,  # Dotted eighth at 120 BPM
    delay_r_sec: float = 0.250,  # Eighth note offset
    feedback: float = 0.38,
    wet: float = 0.36,
    lp_hz: float = 4200.0,
) -> np.ndarray:
    """Seamless circular stereo ping-pong delay."""
    def _proc(buf: np.ndarray) -> np.ndarray:
        n = buf.shape[0]
        dl = int(round(delay_l_sec * SR))
        dr = int(round(delay_r_sec * SR))
        # Tap-accumulated ping-pong (8 echoes gives < -35 dB decay cleanly & fast in numpy)
        out = np.zeros_like(buf)
        tap_l = butter_filter(buf[:, 0] * 0.7 + buf[:, 1] * 0.3, lp_hz, 'lowpass', order=2)
        tap_l = butter_filter(tap_l, 260.0, 'highpass', order=1)
        tap_r = butter_filter(buf[:, 1] * 0.7 + buf[:, 0] * 0.3, lp_hz, 'lowpass', order=2)
        tap_r = butter_filter(tap_r, 260.0, 'highpass', order=1)

        cur_l = tap_l
        cur_r = tap_r
        gain = 1.0
        for step in range(8):
            gain *= feedback if step > 0 else 1.0
            shift_l = dl * (step + 1)
            shift_r = dr + dl * step
            if shift_l < n:
                out[shift_l:, 0] += cur_l[:n - shift_l] * gain
            if shift_r < n:
                out[shift_r:, 1] += cur_r[:n - shift_r] * gain
            # Ping-pong cross + slight high-frequency rolloff per bounce
            next_l = butter_filter(cur_r, 3400.0, 'lowpass', order=1)
            next_r = butter_filter(cur_l, 3400.0, 'lowpass', order=1)
            cur_l, cur_r = next_l, next_r
        return buf + out * wet

    return circular_apply(stereo, _proc)


def stereo_plate_reverb(
    stereo: np.ndarray,
    rt60: float = 1.65,
    wet: float = 0.28,
    damp_hz: float = 5400.0,
    hp_hz: float = 220.0,
) -> np.ndarray:
    """Dense stereo FFT-convolved synthetic 80s studio plate reverb (circularly wrapped)."""
    ir_len = int(SR * min(2.8, rt60 * 1.35))
    t = np.arange(ir_len, dtype=np.float64) / SR
    decay = np.exp(-6.907755 * t / rt60)  # -60 dB at rt60

    # Smooth pre-delay & velvet onset
    onset = 1.0 - np.exp(-t / 0.018)
    env = decay * onset

    ir_l = RNG.standard_normal(ir_len) * env
    ir_r = RNG.standard_normal(ir_len) * env

    # Early reflections for rich room width
    for delay_ms, amp_l, amp_r in [
        (11.3, 0.55, 0.22), (17.9, 0.24, 0.52), (26.4, 0.44, 0.18),
        (34.7, 0.19, 0.41), (47.2, 0.34, 0.29), (61.8, 0.25, 0.33),
    ]:
        idx = int(delay_ms * SR / 1000.0)
        if idx < ir_len:
            ir_l[idx] += amp_l
            ir_r[idx] += amp_r

    ir_l = butter_filter(butter_filter(ir_l, damp_hz, 'lowpass', 2), hp_hz, 'highpass', 2)
    ir_r = butter_filter(butter_filter(ir_r, damp_hz, 'lowpass', 2), hp_hz, 'highpass', 2)

    # Normalize IR energy so wet gain is predictable
    norm = math.sqrt(float(np.sum(ir_l * ir_l) + np.sum(ir_r * ir_r)) * 0.5) + 1e-12
    ir_l /= norm
    ir_r /= norm

    def _conv(buf: np.ndarray) -> np.ndarray:
        wl = signal.fftconvolve(buf[:, 0], ir_l, mode='full')[:buf.shape[0]]
        wr = signal.fftconvolve(buf[:, 1], ir_r, mode='full')[:buf.shape[0]]
        return buf + np.column_stack((wl, wr)) * wet

    return circular_apply(stereo, _conv)


# ==================== 80s DRUM SYNTHESIS ====================
def synth_kick() -> np.ndarray:
    """Punchy LinnDrum/DMX-inspired synthwave kick with crisp beater click."""
    dur = 0.38
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = 47.0 + 138.0 * np.exp(-t / 0.026) + 28.0 * np.exp(-t / 0.085)
    body = osc_sine(freq, n) * np.exp(-t / 0.145)
    # Tight click transient
    click_noise = butter_filter(RNG.standard_normal(n), (1200.0, 4800.0), 'bandpass', 2)
    click = click_noise * np.exp(-t / 0.0045) * 0.42
    punch = osc_triangle(freq * 1.5, n) * np.exp(-t / 0.028) * 0.25
    kick = np.tanh((body * 1.25 + punch + click) * 1.45) * 0.92
    fade_out = np.clip((dur - t) / 0.02, 0.0, 1.0)
    return kick * fade_out


def synth_gated_snare(add_clap: bool = False) -> np.ndarray:
    """Iconic 1980s gated-reverb snare in full stereo."""
    dur = 0.36
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR

    # Tonal drum shell (crisp 205 Hz -> 132 Hz)
    shell_f = 134.0 + 82.0 * np.exp(-t / 0.021)
    shell = (osc_sine(shell_f, n) * 0.72 + osc_triangle(shell_f * 1.48, n) * 0.28) * np.exp(-t / 0.078)

    # Crisp snare wires noise
    wire = butter_filter(RNG.standard_normal(n), (950.0, 8400.0), 'bandpass', 2) * np.exp(-t / 0.088) * 0.74
    crack = butter_filter(RNG.standard_normal(n), 2500.0, 'highpass', 2) * np.exp(-t / 0.011) * 0.62

    dry_mono = np.tanh((shell + wire + crack) * 1.38) * 0.82

    if add_clap:
        clap_env = np.zeros(n, dtype=np.float64)
        for ms in (0.0, 11.0, 22.0, 34.0):
            s = int(ms * SR / 1000.0)
            sub_t = np.maximum(0.0, t - ms / 1000.0)
            clap_env[s:] += np.exp(-sub_t[s:] / 0.016) * (0.45 if ms < 30 else 0.75)
        clap_l = butter_filter(RNG.standard_normal(n), (1100.0, 4200.0), 'bandpass', 2) * clap_env * 0.32
        clap_r = butter_filter(RNG.standard_normal(n), (1100.0, 4200.0), 'bandpass', 2) * clap_env * 0.32
        dry_stereo = np.column_stack((dry_mono + clap_l, dry_mono + clap_r))
    else:
        dry_stereo = np.column_stack((dry_mono, dry_mono))

    # Gated Stereo Reverb tail (dense burst held flat then slammed shut at ~235 ms!)
    gate_env = np.where(
        t < 0.012,
        t / 0.012,
        np.where(t < 0.225, 0.92 - 0.18 * (t / 0.225), np.exp(-(t - 0.225) / 0.022) * 0.74),
    )
    rev_l = butter_filter(RNG.standard_normal(n), (340.0, 6200.0), 'bandpass', 2) * gate_env
    rev_r = butter_filter(RNG.standard_normal(n), (360.0, 6400.0), 'bandpass', 2) * gate_env
    # Give gated tail slight comb shimmer
    rev_l = 0.72 * rev_l + 0.28 * np.roll(rev_r, int(0.017 * SR))
    rev_r = 0.72 * rev_r + 0.28 * np.roll(rev_l, int(0.023 * SR))
    gated_tail = np.column_stack((rev_l, rev_r)) * 0.42

    snare = dry_stereo + gated_tail
    fade = np.clip((dur - t) / 0.018, 0.0, 1.0)[:, None]
    return np.tanh(snare * 1.15) * 0.88 * fade


def synth_hihat(is_open: bool = False) -> np.ndarray:
    """Crisp metallic 808/LinnDrum hi-hat."""
    dur = 0.26 if is_open else 0.062
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    # 6 inharmonic metallic square-ish oscillators
    ratios = [205.3, 304.4, 369.6, 522.7, 540.0, 800.0]
    metal = np.zeros(n, dtype=np.float64)
    for f in ratios:
        metal += np.sign(np.sin(2.0 * math.pi * (f * 3.1) * t + RNG.uniform(0, 6.28)))
    metal /= len(ratios)
    noise = RNG.standard_normal(n) * 0.65
    raw = butter_filter(metal * 0.55 + noise, 6600.0, 'highpass', 3)
    raw = butter_filter(raw, 14800.0, 'lowpass', 2)
    decay = 0.095 if is_open else 0.017
    env = np.exp(-t / decay) * np.clip(t / 0.0015, 0.0, 1.0)
    fade = np.clip((dur - t) / 0.015, 0.0, 1.0)
    return raw * env * fade


def synth_tom(start_hz: float, end_hz: float) -> np.ndarray:
    """Classic 80s Simmons/Linn synth tom with resonant downward pitch sweep."""
    dur = 0.34
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    freq = end_hz + (start_hz - end_hz) * np.exp(-t / 0.055)
    body = osc_sine(freq, n) * 0.78 + osc_triangle(freq * 1.005, n) * 0.25
    attack = butter_filter(RNG.standard_normal(n), (800.0, 3800.0), 'bandpass', 2) * np.exp(-t / 0.011) * 0.38
    env = np.exp(-t / 0.135)
    fade = np.clip((dur - t) / 0.02, 0.0, 1.0)
    return np.tanh((body * env + attack) * 1.35) * 0.85 * fade


def synth_crash() -> np.ndarray:
    """Lush wide stereo synthwave crash cymbal."""
    dur = 2.1
    n = int(dur * SR)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.exp(-t / 0.62) * np.clip(t / 0.004, 0.0, 1.0)
    fade = np.clip((dur - t) / 0.18, 0.0, 1.0)
    l = butter_filter(RNG.standard_normal(n), 4200.0, 'highpass', 2)
    r = butter_filter(RNG.standard_normal(n), 4500.0, 'highpass', 2)
    # Metallic shimmer harmonics
    shimmer = np.zeros(n, dtype=np.float64)
    for f in (3120.0, 4480.0, 5890.0, 7420.0, 9130.0):
        shimmer += np.sin(2.0 * math.pi * f * t + RNG.uniform(0, 6.28)) * 0.12
    cl = (l * 0.75 + shimmer) * env * fade
    cr = (r * 0.75 - shimmer * 0.8) * env * fade
    return np.column_stack((cl, cr)) * 0.45


def synth_riser(dur_sec: float = 2.0) -> np.ndarray:
    """Filtered analog white-noise sweep for pre-chorus lift."""
    n = int(round(dur_sec * SR))
    t = np.arange(n, dtype=np.float64) / SR
    frac = t / dur_sec
    nl = RNG.standard_normal(n)
    nr = RNG.standard_normal(n)
    cutoff = 280.0 * ((7600.0 / 280.0) ** (frac ** 1.35))
    fl = resonant_lpf_env(nl, cutoff, q=2.8, stages=1)
    fr = resonant_lpf_env(nr, cutoff * 1.03, q=2.8, stages=1)
    env = (frac ** 1.9) * np.clip((dur_sec - t) / 0.035, 0.0, 1.0)
    return np.column_stack((fl * env, fr * env)) * 0.28


# ==================== SYNTH INSTRUMENTS ====================
def synth_bass_note(midi: int, dur_sec: float, velocity: float, brightness: float) -> np.ndarray:
    """Prophet-5 / Juno-106 driving 16th-note analog bass pluck."""
    total_sec = dur_sec + 0.055
    n = int(round(total_sec * SR))
    hz = midi_to_hz(midi)

    # Dual slightly detuned saw + warm sub-octave sine
    s1 = osc_saw(hz * 0.9985, n, phase0=RNG.uniform(0, 1))
    s2 = osc_saw(hz * 1.0018, n, phase0=RNG.uniform(0, 1))
    sub = osc_sine(hz * 0.5, n, phase0=0.0)
    raw = (s1 + s2) * 0.44 + sub * 0.46

    # Snappy 24 dB/oct filter envelope
    t = np.arange(n, dtype=np.float64) / SR
    f_env = np.exp(-t / 0.068)
    base_cut = 190.0 + 360.0 * brightness
    peak_cut = base_cut + (980.0 + 1750.0 * brightness) * velocity
    cutoff = base_cut + (peak_cut - base_cut) * f_env

    filtered = resonant_lpf_env(raw, cutoff, q=1.55, stages=2)
    amp = adsr_env(n, a=0.0025, d=0.055, s=0.68, r=0.032, gate_sec=dur_sec * 0.88)
    # Soft analog drive
    return np.tanh(filtered * amp * 1.35) * 0.72 * velocity


def synth_pad_chord(midis: Sequence[int], dur_sec: float, brightness: float = 0.5) -> np.ndarray:
    """Warm Juno-106 detuned stereo polysynth pad."""
    release = 0.42
    total_sec = dur_sec + release
    n = int(round(total_sec * SR))
    t = np.arange(n, dtype=np.float64) / SR

    left = np.zeros(n, dtype=np.float64)
    right = np.zeros(n, dtype=np.float64)

    for idx, m in enumerate(midis):
        hz = midi_to_hz(m)
        # Subtle PWM motion
        pw = 0.46 + 0.14 * np.sin(2.0 * math.pi * (0.35 + idx * 0.09) * t + idx)
        v_l = (
            osc_saw(hz * 0.9968, n, phase0=RNG.uniform(0, 1)) * 0.55
            + osc_pulse(hz * 1.0022, n, pw=pw, phase0=RNG.uniform(0, 1)) * 0.45
        )
        v_r = (
            osc_saw(hz * 1.0032, n, phase0=RNG.uniform(0, 1)) * 0.55
            + osc_pulse(hz * 0.9978, n, pw=1.0 - pw, phase0=RNG.uniform(0, 1)) * 0.45
        )
        left += v_l
        right += v_r

    scale = 1.0 / max(1.0, math.sqrt(len(midis)))
    left *= scale
    right *= scale

    # Warm filter contour
    fc = 720.0 + 1350.0 * brightness + 340.0 * np.sin(math.pi * np.clip(t / dur_sec, 0.0, 1.0))
    left = resonant_lpf_env(left, fc, q=0.95, stages=2)
    right = resonant_lpf_env(right, fc * 1.02, q=0.95, stages=2)

    amp = adsr_env(n, a=0.14, d=0.25, s=0.82, r=release, gate_sec=dur_sec)
    return np.column_stack((left * amp, right * amp)) * 0.34


def synth_arp_note(midi: int, dur_sec: float, brightness: float, pan: float) -> np.ndarray:
    """Crisp shimmering 16th-note synthwave arpeggio pluck."""
    total_sec = dur_sec + 0.12
    n = int(round(total_sec * SR))
    t = np.arange(n, dtype=np.float64) / SR
    hz = midi_to_hz(midi)

    raw = (
        osc_pulse(hz, n, pw=0.32, phase0=RNG.uniform(0, 1)) * 0.58
        + osc_saw(hz * 1.003, n, phase0=RNG.uniform(0, 1)) * 0.42
    )
    fc = 420.0 + (2200.0 + 2600.0 * brightness) * np.exp(-t / 0.075)
    filt = resonant_lpf_env(raw, fc, q=1.8, stages=1)
    amp = adsr_env(n, a=0.002, d=0.065, s=0.22, r=0.075, gate_sec=dur_sec * 0.72)
    return pan_stereo(filt * amp * 0.38, pan)


def synth_lead_phrase(
    notes: Sequence[tuple[float, float, str, float]],
    phrase_start_bar: int,
) -> tuple[int, np.ndarray]:
    """
    Renders a continuous monophonic soaring 80s analog brass/saw lead with
    portamento glide, delayed vibrato, and resonant filter bloom.
    Each note: (beat_offset_in_phrase, dur_beats, note_name, velocity)
    """
    max_end = max(b + d for b, d, _, _ in notes) + 1.0
    total_sec = max_end * BEAT_SEC
    n = int(round(total_sec * SR))
    t = np.arange(n, dtype=np.float64) / SR

    freq_track = np.full(n, midi_to_hz(note_to_midi(notes[0][2])), dtype=np.float64)
    amp_track = np.zeros(n, dtype=np.float64)
    cut_track = np.full(n, 700.0, dtype=np.float64)
    vib_depth = np.zeros(n, dtype=np.float64)

    prev_hz = midi_to_hz(note_to_midi(notes[0][2]))
    for idx, (b_off, d_beats, nname, vel) in enumerate(notes):
        s_idx = int(round(b_off * BEAT_SEC * SR))
        gate_sec = max(0.06, d_beats * BEAT_SEC * 0.92)
        rel_sec = 0.24
        note_len = int(round((gate_sec + rel_sec) * SR))
        e_idx = min(n, s_idx + note_len)
        seg = e_idx - s_idx
        if seg <= 0:
            continue

        target_hz = midi_to_hz(note_to_midi(nname))
        nt = np.arange(seg, dtype=np.float64) / SR

        # Expressive 28ms portamento glide on legato jumps
        glide_tau = 0.026 if idx > 0 else 0.004
        seg_freq = target_hz + (prev_hz - target_hz) * np.exp(-nt / glide_tau)
        freq_track[s_idx:e_idx] = seg_freq
        if e_idx < n:
            freq_track[e_idx:] = target_hz
        prev_hz = target_hz

        # Delayed analog vibrato (blooms in after 150ms on sustained notes)
        vd = np.clip((nt - 0.14) / 0.22, 0.0, 1.0) * 0.0075
        vib_depth[s_idx:e_idx] = np.maximum(vib_depth[s_idx:e_idx], vd)

        # Amplitude & warm analog brass filter bloom (tame upper register so B5/C6 stays silky)
        env = adsr_env(seg, a=0.022, d=0.14, s=0.84, r=rel_sec, gate_sec=gate_sec) * vel
        amp_track[s_idx:e_idx] = np.maximum(amp_track[s_idx:e_idx], env)

        hi_damp = float(np.clip(1.0 - max(0.0, (target_hz - 650.0) / 900.0) * 0.32, 0.68, 1.0))
        f_bloom = (980.0 + 2450.0 * (1.0 - np.exp(-nt / 0.055)) * np.exp(-nt / 0.52) + 920.0 * env) * hi_damp
        cut_track[s_idx:e_idx] = np.maximum(cut_track[s_idx:e_idx], f_bloom)

    vib = 1.0 + vib_depth * np.sin(2.0 * math.pi * 5.0 * t)
    f_mod = freq_track * vib

    # Supersaw-inspired dual stereo brass voices + warm sub-octave triangle body
    v1 = osc_saw(f_mod * 0.9962, n, phase0=0.11)
    v2 = osc_saw(f_mod * 1.0040, n, phase0=0.47)
    v3 = osc_triangle(f_mod * 0.5, n, phase0=0.23) * 0.36
    v4 = osc_saw(f_mod * 1.0000, n, phase0=0.73) * 0.42

    raw_l = (v1 * 0.72 + v2 * 0.28 + v3 + v4 * 0.48) * 0.54
    raw_r = (v2 * 0.72 + v1 * 0.28 + v3 + v4 * 0.48) * 0.54

    filt_l = resonant_lpf_env(raw_l, cut_track, q=1.12, stages=2)
    filt_r = resonant_lpf_env(raw_r, cut_track * 1.03, q=1.12, stages=2)

    lead = np.column_stack((np.tanh(filt_l * 1.25), np.tanh(filt_r * 1.25))) * amp_track[:, None] * 0.50
    start_sample = int(round(phrase_start_bar * BAR_SEC * SR))
    return start_sample, lead


# ==================== ARRANGEMENT DEFINITION ====================
# 32 bars of A Minor Outrun progression:
# Section A  (Bars  0-7 ): Am | Am | F  | F  | C  | C  | G  | Em
# Section A' (Bars  8-15): Am | Am | F  | F  | Dm | Dm | E  | E
# Section B  (Bars 16-23): Am | Am | F  | F  | C  | C  | G  | G
# Section B' (Bars 24-31): F  | F  | G  | G  | Am | Am | F  | G

CHORDS: dict[str, dict[str, object]] = {
    'Am': {'bass': 'A1', 'pad': ['A2', 'E3', 'A3', 'C4', 'E4'], 'arp': ['A3', 'C4', 'E4', 'A4', 'E4', 'C4', 'B4', 'A4']},
    'F':  {'bass': 'F1', 'pad': ['F2', 'C3', 'F3', 'A3', 'E4'], 'arp': ['F3', 'A3', 'C4', 'F4', 'E4', 'C4', 'A4', 'F4']},
    'C':  {'bass': 'C2', 'pad': ['C3', 'G3', 'C4', 'E4', 'G4'], 'arp': ['C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'B4', 'G4']},
    'G':  {'bass': 'G1', 'pad': ['G2', 'D3', 'G3', 'B3', 'D4'], 'arp': ['G3', 'B3', 'D4', 'G4', 'D4', 'B3', 'A4', 'G4']},
    'Em': {'bass': 'E1', 'pad': ['E2', 'B2', 'E3', 'G3', 'D4'], 'arp': ['E3', 'G3', 'B3', 'E4', 'D4', 'B3', 'G4', 'E4']},
    'Dm': {'bass': 'D2', 'pad': ['D3', 'A3', 'D4', 'F4', 'A4'], 'arp': ['D4', 'F4', 'A4', 'D5', 'A4', 'F4', 'C5', 'A4']},
    'E':  {'bass': 'E1', 'pad': ['E2', 'B2', 'E3', 'G#3', 'D4'], 'arp': ['E3', 'G#3', 'B3', 'E4', 'D4', 'B3', 'G#4', 'E4']},
}

BAR_PROGRESSION = [
    # Section A (0..7)
    'Am', 'Am', 'F', 'F', 'C', 'C', 'G', 'Em',
    # Section A' (8..15)
    'Am', 'Am', 'F', 'F', 'Dm', 'Dm', 'E', 'E',
    # Section B (16..23)
    'Am', 'Am', 'F', 'F', 'C', 'C', 'G', 'G',
    # Section B' (24..31)
    'F', 'F', 'G', 'G', 'Am', 'Am', 'F', 'G',
]
assert len(BAR_PROGRESSION) == NUM_BARS


def build_sidechain_curve() -> np.ndarray:
    """Smooth 4-on-the-floor kick ducking envelope (pumps pads & bass cleanly)."""
    n_beat = int(round(BEAT_SEC * SR))
    t = np.arange(n_beat, dtype=np.float64) / SR
    # Duck to 0.34 right on the kick, recover smoothly over ~175 ms
    beat_env = 1.0 - 0.66 * np.exp(-t / 0.088)
    beat_env[:int(0.004 * SR)] = np.linspace(1.0, 0.34, int(0.004 * SR))
    total_beats = NUM_BARS * 4
    curve = np.tile(beat_env, total_beats)
    return curve[:LOOP_SAMPLES]


def render_track() -> np.ndarray:
    print(f"Synthesizing {NUM_BARS}-bar Outrun loop ({LOOP_SEC:.3f}s @ {BPM:.0f} BPM, {SR} Hz)...")

    drums = np.zeros((LOOP_SAMPLES, 2), dtype=np.float64)
    bass = np.zeros((LOOP_SAMPLES, 2), dtype=np.float64)
    pads = np.zeros((LOOP_SAMPLES, 2), dtype=np.float64)
    arp = np.zeros((LOOP_SAMPLES, 2), dtype=np.float64)
    lead = np.zeros((LOOP_SAMPLES, 2), dtype=np.float64)
    fx = np.zeros((LOOP_SAMPLES, 2), dtype=np.float64)

    # Pre-synthesize drum kit
    kick = synth_kick()
    snare_dry = synth_gated_snare(add_clap=False)
    snare_big = synth_gated_snare(add_clap=True)
    chh = synth_hihat(is_open=False)
    ohh = synth_hihat(is_open=True)
    crash = synth_crash()
    toms = [
        (synth_tom(240.0, 128.0), -0.55),
        (synth_tom(190.0, 100.0), -0.18),
        (synth_tom(150.0, 78.0), 0.22),
        (synth_tom(118.0, 58.0), 0.60),
    ]

    # ---------- 1. DRUMS & FX ----------
    for bar in range(NUM_BARS):
        bar_start = int(round(bar * BAR_SEC * SR))
        in_chorus = bar >= 16

        # Section crash hits
        if bar in (0, 16, 24):
            add_wrapped(drums, bar_start, crash * (1.0 if bar == 16 else 0.82))

        # Pre-chorus noise riser (Bar 15) and mini turnaround lift (Bar 31)
        if bar == 15:
            add_wrapped(fx, bar_start, synth_riser(2.0) * 1.0)
        elif bar == 31:
            add_wrapped(fx, bar_start + int(round(1.0 * SR)), synth_riser(1.0) * 0.62)

        for step in range(16):
            st_pos = bar_start + int(round(step * STEP_SEC * SR))

            # Bar 15 & Bar 31 drum fills override beats 3-4
            is_fill_bar_15 = (bar == 15 and step >= 10)
            is_fill_bar_31 = (bar == 31 and step >= 10)
            is_mini_fill = (bar in (7, 23) and step >= 12)

            if is_fill_bar_15:
                # Classic 80s gated snare + tom ramp into chorus
                if step in (10, 11):
                    add_wrapped(drums, st_pos, snare_dry * 0.72)
                elif step in (12, 13, 14, 15):
                    tom_clip, tom_pan = toms[step - 12]
                    add_wrapped(drums, st_pos, pan_stereo(tom_clip * 0.92, tom_pan))
                continue

            if is_fill_bar_31:
                # Driving Simmons tom descent back into Bar 0
                if step == 10:
                    add_wrapped(drums, st_pos, snare_big * 0.85)
                elif step in (12, 13, 14, 15):
                    tom_clip, tom_pan = toms[step - 12]
                    add_wrapped(drums, st_pos, pan_stereo(tom_clip * 0.96, tom_pan))
                continue

            if is_mini_fill:
                tom_idx = min(3, step - 12)
                tom_clip, tom_pan = toms[tom_idx]
                add_wrapped(drums, st_pos, pan_stereo(tom_clip * 0.78, tom_pan))
                if step == 12:
                    add_wrapped(drums, st_pos, pan_stereo(kick * 0.7, 0.0))
                continue

            # 4-on-the-floor kick + occasional subtle 16th pickup at end of bar
            if step in (0, 4, 8, 12):
                vel = 1.0 if step == 0 else (0.94 if step == 8 else 0.90)
                add_wrapped(drums, st_pos, pan_stereo(kick * vel, 0.0))
            elif step == 14 and bar % 4 == 3:
                add_wrapped(drums, st_pos, pan_stereo(kick * 0.65, 0.0))

            # Gated snare on 2 and 4 (steps 4 & 12)
            if step in (4, 12):
                sn = snare_big if in_chorus else snare_dry
                add_wrapped(drums, st_pos, sn * (0.96 if in_chorus else 0.88))

            # Hi-hat groove
            use_open_hat = (bar >= 12) and (step in (2, 6, 10, 14))
            if use_open_hat:
                add_wrapped(drums, st_pos, pan_stereo(ohh * (0.28 if in_chorus else 0.22), 0.26))
            else:
                if step % 2 == 0:
                    vel = 0.25 if step % 4 == 2 else 0.16
                else:
                    vel = 0.12 if (bar >= 4) else 0.08
                add_wrapped(drums, st_pos, pan_stereo(chh * vel, -0.22 if step % 2 else 0.22))

    # ---------- 2. ROLLING 16TH-NOTE OUTRUN BASSLINE ----------
    bass_octave_pat = [0, 0, 12, 0,  0, 0, 12, 0,  0, 0, 12, 0,  0, 12, 0, 12]
    bass_vel_pat =    [1.0, 0.68, 0.84, 0.64,  0.94, 0.68, 0.86, 0.66,
                       0.98, 0.68, 0.86, 0.64,  0.92, 0.78, 0.86, 0.76]

    for bar in range(NUM_BARS):
        chord_name = BAR_PROGRESSION[bar]
        root_midi = note_to_midi(str(CHORDS[chord_name]['bass']))
        next_chord = BAR_PROGRESSION[(bar + 1) % NUM_BARS]
        next_root = note_to_midi(str(CHORDS[next_chord]['bass']))
        bar_start = int(round(bar * BAR_SEC * SR))

        # Organic filter-sweep brightness arc across each 8-bar phrase
        phrase_pos = (bar % 8) / 7.0
        section_energy = 0.42 if bar < 8 else (0.64 if bar < 16 else (0.86 if bar < 24 else 0.94))
        brightness = np.clip(section_energy * 0.75 + phrase_pos * 0.30, 0.25, 1.0)

        for step in range(16):
            st_pos = bar_start + int(round(step * STEP_SEC * SR))
            midi = root_midi + bass_octave_pat[step]
            # Smooth pickup note on step 15 when chord changes
            if step == 15 and next_root != root_midi:
                midi = next_root - 2 if next_root > root_midi else next_root + 2
            note_mono = synth_bass_note(midi, STEP_SEC, bass_vel_pat[step], float(brightness))
            add_wrapped(bass, st_pos, pan_stereo(note_mono, 0.0))

    # ---------- 3. LUSH JUNO CHORUS PADS ----------
    # Merge adjacent identical bars for sustained breathing chord voicings
    bar = 0
    while bar < NUM_BARS:
        chord_name = BAR_PROGRESSION[bar]
        span = 1
        while bar + span < NUM_BARS and BAR_PROGRESSION[bar + span] == chord_name and span < 2:
            span += 1
        pad_midis = [note_to_midi(n) for n in CHORDS[chord_name]['pad']]  # type: ignore[union-attr]
        bright = 0.45 if bar < 8 else (0.62 if bar < 16 else 0.82)
        pad_clip = synth_pad_chord(pad_midis, span * BAR_SEC, brightness=bright)
        add_wrapped(pads, int(round(bar * BAR_SEC * SR)), pad_clip)
        bar += span

    # ---------- 4. 16TH-NOTE SHIMMERING ARPEGGIATOR ----------
    for bar in range(NUM_BARS):
        if bar < 4:
            continue  # Let the bass + pad establish the neon road first, then arp enters at Bar 4!
        chord_name = BAR_PROGRESSION[bar]
        arp_notes = [note_to_midi(n) for n in CHORDS[chord_name]['arp']]  # type: ignore[union-attr]
        bar_start = int(round(bar * BAR_SEC * SR))
        arp_gain = 0.52 if bar < 8 else (0.78 if bar < 16 else 0.94)
        arp_bright = 0.45 if bar < 8 else (0.68 if bar < 16 else 0.86)

        for step in range(16):
            st_pos = bar_start + int(round(step * STEP_SEC * SR))
            midi = arp_notes[step % len(arp_notes)]
            # Subtle stereo drift across the arp sequence
            pan = 0.48 * math.sin(2.0 * math.pi * (bar * 16 + step) / 16.0)
            vel = 1.0 if step % 4 == 0 else (0.78 if step % 2 == 0 else 0.62)
            note_st = synth_arp_note(midi, STEP_SEC, arp_bright, pan) * (arp_gain * vel)
            add_wrapped(arp, st_pos, note_st)

    # ---------- 5. COUNTER-HOOK (SECTION A', BARS 8-15) & HEROIC ANTHEM LEAD (BARS 16-31) ----------
    # Subtle nostalgic pulse counter-melody in Section A' (Bars 8-15)
    counter_notes = [
        (0.0, 1.5, 'E5', 0.58), (1.5, 0.5, 'D5', 0.52), (2.0, 2.0, 'C5', 0.56),
        (6.0, 1.0, 'B4', 0.50), (7.0, 1.0, 'C5', 0.55),
        (8.0, 1.5, 'A4', 0.56), (9.5, 0.5, 'C5', 0.54), (10.0, 2.0, 'E5', 0.60),
        (16.0, 1.5, 'F5', 0.62), (17.5, 0.5, 'E5', 0.56), (18.0, 2.0, 'D5', 0.60),
        (24.0, 2.0, 'E5', 0.66), (26.0, 1.0, 'F5', 0.64), (27.0, 1.0, 'E5', 0.68),
        (28.0, 2.0, 'G#5', 0.72), (30.0, 2.0, 'B5', 0.76),
    ]
    c_start, c_clip = synth_lead_phrase(counter_notes, phrase_start_bar=8)
    add_wrapped(lead, c_start, c_clip * 0.58)

    # Section B (Bars 16-23) — Main Outrun Anthem Lead
    chorus_b1 = [
        # Am (beats 0..8)
        (0.0, 1.5, 'E5', 0.96), (1.5, 0.5, 'G5', 0.90), (2.0, 2.0, 'A5', 1.00),
        (4.0, 1.0, 'G5', 0.92), (5.0, 1.0, 'E5', 0.90), (6.0, 1.0, 'D5', 0.88), (7.0, 1.0, 'C5', 0.88),
        # F (beats 8..16)
        (8.0, 1.5, 'C5', 0.92), (9.5, 0.5, 'D5', 0.90), (10.0, 2.0, 'E5', 0.98),
        (12.0, 1.0, 'D5', 0.90), (13.0, 1.0, 'C5', 0.88), (14.0, 2.0, 'A4', 0.90),
        # C (beats 16..24)
        (16.0, 1.0, 'G4', 0.86), (17.0, 1.0, 'C5', 0.92), (18.0, 1.5, 'E5', 0.98), (19.5, 0.5, 'G5', 0.95),
        (20.0, 2.0, 'E5', 0.96), (22.0, 1.0, 'D5', 0.90), (23.0, 1.0, 'C5', 0.90),
        # G (beats 24..32)
        (24.0, 3.0, 'D5', 0.95), (27.0, 1.0, 'E5', 0.92),
        (28.0, 1.0, 'D5', 0.92), (29.0, 1.0, 'B4', 0.88), (30.0, 2.0, 'G4', 0.88),
    ]
    b1_start, b1_clip = synth_lead_phrase(chorus_b1, phrase_start_bar=16)
    add_wrapped(lead, b1_start, b1_clip * 0.96)

    # Section B' (Bars 24-31) — Overdrive High-Register Climax & Turnaround
    chorus_b2 = [
        # F (beats 0..8)
        (0.0, 1.5, 'A5', 1.00), (1.5, 0.5, 'G5', 0.94), (2.0, 2.0, 'E5', 0.95),
        (4.0, 1.0, 'C5', 0.88), (5.0, 1.0, 'D5', 0.90), (6.0, 1.0, 'E5', 0.94), (7.0, 1.0, 'F5', 0.95),
        # G (beats 8..16)
        (8.0, 1.5, 'G5', 0.98), (9.5, 0.5, 'A5', 0.96), (10.0, 2.0, 'B5', 1.00),
        (12.0, 1.0, 'A5', 0.95), (13.0, 1.0, 'G5', 0.92), (14.0, 2.0, 'D5', 0.90),
        # Am (beats 16..24)
        (16.0, 1.5, 'C6', 1.00), (17.5, 0.5, 'B5', 0.96), (18.0, 2.0, 'A5', 1.00),
        (20.0, 1.0, 'G5', 0.94), (21.0, 1.0, 'E5', 0.92), (22.0, 2.0, 'A5', 0.96),
        # F (beats 24..28) -> G (beats 28..32)
        (24.0, 1.0, 'F5', 0.92), (25.0, 1.0, 'E5', 0.90), (26.0, 2.0, 'C5', 0.90),
        (28.0, 2.0, 'D5', 0.94), (30.0, 1.0, 'E5', 0.96), (31.0, 1.0, 'G5', 0.98),
    ]
    b2_start, b2_clip = synth_lead_phrase(chorus_b2, phrase_start_bar=24)
    add_wrapped(lead, b2_start, b2_clip * 1.00)

    # ---------- 6. STEREO EFFECTS & SIDECHAIN PUMP ----------
    print("Applying BBD stereo chorus, dotted-eighth ping-pong delay, and 80s plate reverb...")
    sc = build_sidechain_curve()[:, None]

    # Pads: rich Juno chorus + plate reverb + strong sidechain breathing
    pads = stereo_bbd_chorus(pads, rate_hz=0.25, depth_ms=3.4, base_ms=11.0, wet=0.62)
    pads = stereo_plate_reverb(pads, rt60=1.8, wet=0.30, damp_hz=4800.0, hp_hz=260.0)
    pads = butter_filter(pads, 180.0, 'highpass', 2)  # Keep low end clean for kick & bass
    pads *= (0.45 + 0.55 * sc)

    # Arp: crisp dotted-eighth ping-pong delay + light plate shimmer + mild ducking
    arp = ping_pong_delay(arp, delay_l_sec=0.375, delay_r_sec=0.250, feedback=0.40, wet=0.42, lp_hz=4600.0)
    arp = stereo_plate_reverb(arp, rt60=1.2, wet=0.18, damp_hz=6200.0, hp_hz=350.0)
    arp = butter_filter(arp, 260.0, 'highpass', 2)
    arp *= (0.72 + 0.28 * sc)

    # Lead: stereo chorus shimmer + ping-pong echo + lush stadium plate reverb
    lead = stereo_bbd_chorus(lead, rate_hz=0.1875, depth_ms=2.2, base_ms=9.0, wet=0.34)
    lead = ping_pong_delay(lead, delay_l_sec=0.375, delay_r_sec=0.500, feedback=0.34, wet=0.32, lp_hz=3800.0)
    lead = stereo_plate_reverb(lead, rt60=1.9, wet=0.34, damp_hz=5200.0, hp_hz=300.0)
    lead = butter_filter(lead, 240.0, 'highpass', 2)
    lead *= (0.82 + 0.18 * sc)

    # Bass: tight mono low-end + subtle upper-harmonic width + punchy kick sidechain
    bass_low = butter_filter(bass, 160.0, 'lowpass', 2)
    bass_high = butter_filter(bass, 160.0, 'highpass', 2)
    bass_high = stereo_bbd_chorus(bass_high, rate_hz=0.125, depth_ms=1.6, base_ms=8.0, wet=0.26)
    bass = (bass_low + bass_high) * (0.58 + 0.42 * sc)

    # Drums: subtle room glue on top of already gated snare
    drums = stereo_plate_reverb(drums, rt60=0.85, wet=0.07, damp_hz=6800.0, hp_hz=420.0)

    # ---------- 7. MIX BUS & MASTERING ----------
    print("Mixing and mastering stereo bus...")
    mix = (
        drums * 0.78
        + bass * 0.72
        + pads * 0.56
        + arp * 0.52
        + lead * 0.62
        + fx * 0.58
    )

    # Clean sub-30 Hz DC/rumble removal (circularly wrapped)
    mix = circular_apply(mix, lambda b: butter_filter(b, 30.0, 'highpass', 2))

    # Gentle analog mastering tilt: slight mud cut around 260 Hz, subtle air presence above 8.5 kHz
    def _master_eq(buf: np.ndarray) -> np.ndarray:
        mud = butter_filter(buf, (200.0, 340.0), 'bandpass', 2)
        air = butter_filter(buf, 8500.0, 'highpass', 2)
        return buf - 0.12 * mud + 0.10 * air

    mix = circular_apply(mix, _master_eq)

    # Smooth bus glue compressor (circularly wrapped so gain reduction wraps seamlessly!)
    def _bus_comp(buf: np.ndarray) -> np.ndarray:
        # Fast RMS envelope detector via low-passed squared magnitude
        energy = np.mean(buf * buf, axis=1)
        sos = signal.butter(1, 14.0, btype='lowpass', fs=SR, output='sos')
        rms = np.sqrt(np.maximum(1e-12, signal.sosfilt(sos, energy)))
        thresh = 0.24
        ratio = 2.6
        gain = np.where(rms > thresh, (thresh * ((rms / thresh) ** (1.0 / ratio))) / rms, 1.0)
        return buf * gain[:, None]

    mix = circular_apply(mix, _bus_comp)

    # Warm analog tape soft clip + peak normalize to -1.0 dBFS (~0.891)
    mix = np.tanh(mix * 1.18) / math.tanh(1.18)
    peak = float(np.max(np.abs(mix))) + 1e-12
    target_peak = 10.0 ** (-1.0 / 20.0)  # -1.0 dBFS
    mix = mix * (target_peak / peak)

    return mix


def write_wav_16bit(path: Path, stereo: np.ndarray) -> None:
    clipped = np.clip(stereo, -1.0, 1.0)
    pcm = np.round(clipped * 32767.0).astype('<i2')
    with wave.open(str(path), 'wb') as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SR)
        wf.writeframes(pcm.tobytes())


def main() -> None:
    repo_root = Path(__file__).resolve().parent.parent
    out_dir = repo_root / 'src' / 'assets' / 'audio'
    out_dir.mkdir(parents=True, exist_ok=True)

    wav_path = Path('/tmp/highway_outrun_loop.wav')
    mp3_path = out_dir / 'highway_outrun_loop.mp3'

    mix = render_track()

    # Diagnostics: RMS, Peak, Loop Seam Continuity
    rms_l = float(np.sqrt(np.mean(mix[:, 0] ** 2)))
    rms_r = float(np.sqrt(np.mean(mix[:, 1] ** 2)))
    rms_db = 20.0 * math.log10(max(1e-12, (rms_l + rms_r) * 0.5))
    peak_db = 20.0 * math.log10(max(1e-12, float(np.max(np.abs(mix)))))
    seam_jump = float(np.max(np.abs(mix[0] - mix[-1])))
    max_step = float(np.max(np.abs(np.diff(mix, axis=0))))

    print(f"Master stats -> RMS: {rms_db:.2f} dBFS | Peak: {peak_db:.2f} dBFS")
    print(f"Loop seam    -> |end - start|: {seam_jump:.5f} (typical max sample delta: {max_step:.5f})")

    write_wav_16bit(wav_path, mix)
    print(f"Wrote WAV master: {wav_path} ({wav_path.stat().st_size / 1024:.1f} KB)")

    # Encode clean stereo MP3 (128 kbps CBR with LAME gapless Xing tag)
    cmd = [
        'ffmpeg', '-y', '-hide_banner', '-loglevel', 'error',
        '-i', str(wav_path),
        '-codec:a', 'libmp3lame',
        '-b:a', '128k',
        '-ar', str(SR),
        '-ac', '2',
        '-write_xing', '1',
        str(mp3_path),
    ]
    subprocess.run(cmd, check=True)
    print(f"Encoded MP3 loop: {mp3_path} ({mp3_path.stat().st_size / 1024:.1f} KB)")


if __name__ == '__main__':
    main()
