// The orchestra of "Carry the Sun", built from arithmetic: no recordings, no
// DOM. It runs in a worker (soundWorker.js), so making it never costs a frame.
//
// Every instrument is modelled on how the real one makes sound. Plucks are a
// noise burst in a tuned delay line, the piano is stiff strings that ring in
// two stages, bells and bamboo are struck modes, and voices and bows are
// harmonics shaped by a body. Held sounds are built from whole cycles, so
// their loops are seamless by construction.

export const RATE = 44100;
/** Choir and bows hold nothing above 5 kHz, so half the samples carry them. */
const HALF = RATE / 2;
const TAU = Math.PI * 2;
const { sin, cos, exp, sqrt, abs, min, max, floor, round } = Math;
export const hertz = (note) => 440 * 2 ** ((note - 69) / 12);

/** Repeatable noise from -1 to 1, independent of the game's random stream. */
export function noiseSource(seed) {
  let s = seed | 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return s / 2147483648;
  };
}

/** Two-pole filter from the Audio EQ Cookbook, returned as a per-sample function. */
export function biquad(type, freq, q, rate = RATE) {
  const w = (TAU * min(freq, rate * 0.45)) / rate;
  const alpha = sin(w) / (2 * q);
  const c = cos(w);
  const a0 = 1 + alpha;
  const b =
    type === "low"
      ? [(1 - c) / 2, 1 - c, (1 - c) / 2]
      : type === "high"
        ? [(1 + c) / 2, -1 - c, (1 + c) / 2]
        : [alpha, 0, -alpha];
  const [b0, b1, b2] = b.map((v) => v / a0);
  const a1 = (-2 * c) / a0,
    a2 = (1 - alpha) / a0;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  return (x) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

// Bring the loudest 60 ms to one level, so a written velocity means the same
// thing at the bottom and the top of every instrument.
export function level(data, rms = 0.2, rate = RATE) {
  const n = floor(rate * 0.06);
  let sum = 0,
    top = 1e-9;
  for (let i = 0; i < data.length; i++) {
    sum += data[i] * data[i];
    if (i >= n) sum -= data[i - n] * data[i - n];
    top = max(top, sum / n);
  }
  const gain = rms / sqrt(top);
  for (let i = 0; i < data.length; i++) data[i] *= gain;
  return data;
}
export function fadeTail(data, seconds) {
  const n = min(data.length, floor(RATE * seconds));
  for (let i = 0; i < n; i++)
    data[data.length - 1 - i] *= 0.5 - 0.5 * cos((Math.PI * i) / n);
  return data;
}

// One string: a shaped burst of noise circulating in a tuned delay with a
// little treble lost on every pass (Karplus and Strong, with tuning by allpass).
function string(out, freq, { ring, bright, pick, seed, gain }) {
  const noise = noiseSource(seed);
  const damp = 0.5 - 0.44 * bright;
  const period = RATE / freq - damp;
  const whole = floor(period - 0.3);
  const part = period - whole;
  const tune = (1 - part) / (1 + part);
  const loss = 10 ** (-3 / (freq * ring));
  const line = new Float32Array(whole);
  let soft = 0,
    softer = 0;
  const open = 0.12 + 0.7 * bright;
  for (let i = 0; i < whole; i++) {
    soft += open * (noise() - soft);
    softer += open * (soft - softer);
    line[i] = softer;
  }
  // The plucking point cancels the harmonics that have a node there.
  const reach = max(1, round(whole * pick));
  const burst = line.map((v, i) => v - line[(i - reach + whole) % whole]);
  let power = 0;
  for (const v of burst) power += v * v;
  const scale = gain / sqrt(power / whole + 1e-9);
  for (let i = 0; i < whole; i++) line[i] = burst[i] * scale;
  let last = 0,
    x1 = 0,
    y1 = 0,
    at = 0;
  for (let i = 0; i < out.length; i++) {
    const v = line[at];
    out[i] += v;
    const low = loss * ((1 - damp) * v + damp * last);
    last = v;
    const y = tune * (low - y1) + x1;
    x1 = low;
    y1 = y;
    line[at] = y;
    if (++at === whole) at = 0;
  }
}

/** Nylon guitar: one soft string, a wooden box and the thumb leaving it. */
function guitar(note) {
  const freq = hertz(note);
  const out = new Float32Array(floor(RATE * min(3.6, 2.5 + 110 / freq)));
  const ring = 6.4 * (110 / freq) ** 0.3;
  const bright = 0.5 + 0.12 * min(1, freq / 500);
  string(out, freq, { ring, bright, pick: 0.21, seed: note * 97, gain: 1 });
  string(out, freq * 1.0004, {
    ring: ring * 0.45,
    bright: bright * 0.8,
    pick: 0.34,
    seed: note * 131,
    gain: 0.5,
  });
  const air = biquad("band", 104, 5),
    top = biquad("band", 212, 4),
    wood = biquad("band", 415, 3),
    hush = biquad("low", 5200, 0.6);
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    out[i] = hush(v + 0.75 * air(v) + 0.7 * top(v) + 0.4 * wood(v));
  }
  soften(out, 0.0025);
  return fadeTail(level(out), 0.5);
}

/** Bandurria: a bright pair of steel strings, the lead of a rondalla. */
function bandurria(note) {
  const freq = hertz(note);
  const out = new Float32Array(floor(RATE * 1.7));
  const ring = 2.6 * (220 / freq) ** 0.35;
  for (const [cents, seed, gain] of [
    [-2.6, 11, 1],
    [2.6, 29, 0.9],
  ])
    string(out, freq * 2 ** (cents / 1200), {
      ring,
      bright: 0.84,
      pick: 0.13,
      seed: note * 53 + seed,
      gain,
    });
  const box = biquad("band", 310, 2.6),
    edge = biquad("band", 1500, 1.4),
    hush = biquad("low", 7800, 0.6);
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    out[i] = hush(v + 0.7 * box(v) + 0.35 * edge(v));
  }
  soften(out, 0.0012);
  return fadeTail(level(out), 0.25);
}

/** A sum of decaying sine modes: [ratio, gain, seconds to fall 60 dB]. */
export function modes(out, freq, list, gain = 1, start = 0) {
  const from = floor(start * RATE);
  for (const [ratio, amp, fall] of list) {
    const f = freq * ratio;
    if (f > RATE * 0.42) continue;
    const w = (TAU * f) / RATE;
    const keep = 10 ** (-3 / (fall * RATE));
    const re = keep * cos(w),
      im = keep * sin(w);
    let x = 0,
      y = amp * gain;
    const n = min(out.length, from + floor(fall * 1.25 * RATE));
    for (let i = from; i < n; i++) {
      out[i] += x;
      const nx = re * x + im * y;
      y = re * y - im * x;
      x = nx;
    }
  }
}

/** Soft piano with felt on the hammers: stiff strings, two-stage decay. */
function piano(note) {
  const freq = hertz(note);
  const length = min(4.2, max(1.6, 4.6 - (note - 36) * 0.048));
  const out = new Float32Array(floor(RATE * length));
  const stiff = 0.00022 * exp((note - 48) * 0.065);
  const long = 11 * exp(-(note - 36) * 0.034);
  const soft = 0.36 + 0.007 * max(0, note - 40);
  const list = [];
  for (let n = 1; n <= 18; n++) {
    const ratio = n * sqrt(1 + stiff * n * n);
    if (freq * ratio > 6500) break;
    const amp = (0.25 + abs(sin(Math.PI * n * 0.121))) * exp(-soft * (n - 1));
    const fall = long / (1 + 0.32 * (n - 1));
    const beat = 2 ** ((0.5 + 0.12 * n) / 1200);
    list.push([ratio, amp * 0.62, fall * 0.34]);
    list.push([ratio * beat, amp * 0.38, fall]);
  }
  modes(out, freq, list);
  const noise = noiseSource(note * 71);
  const felt = biquad("band", 240 + freq * 0.6, 0.8);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    if (t < 0.09) out[i] += 0.5 * felt(noise() * exp(-60 * t));
    if (t < 0.006) out[i] *= 0.5 - 0.5 * cos((Math.PI * t) / 0.006);
  }
  return fadeTail(level(out), 0.5);
}

/** Celesta-like bell, clean enough to double a melody. */
function bell(note) {
  const out = new Float32Array(floor(RATE * 2.8));
  modes(out, hertz(note), [
    [1, 1, 3.2],
    [1.0016, 0.5, 2.6],
    [2.0, 0.16, 1.5],
    [2.756, 0.3, 0.9],
    [5.404, 0.12, 0.35],
    [8.93, 0.05, 0.14],
  ]);
  soften(out, 0.002);
  return fadeTail(level(out, 0.16), 0.5);
}
/** Kulintang: a bossed bronze gong small enough to carry a tune. */
function kulintang(note) {
  const out = new Float32Array(floor(RATE * 2));
  modes(out, hertz(note), [
    [1, 1, 1.9],
    [1.004, 0.45, 1.5],
    [1.53, 0.12, 0.7],
    [2.02, 0.42, 1.1],
    [2.71, 0.2, 0.6],
    [3.98, 0.16, 0.4],
    [5.43, 0.08, 0.2],
  ]);
  const noise = noiseSource(note * 17);
  const tap = biquad("band", 1400, 1.2);
  for (let i = 0; i < RATE * 0.05; i++)
    out[i] += 0.7 * tap(noise() * exp((-90 * i) / RATE));
  soften(out, 0.0015);
  return fadeTail(level(out, 0.18), 0.4);
}
/** Agung: the great low gong. It blooms after the strike. */
function agung() {
  const out = new Float32Array(floor(RATE * 5));
  modes(out, hertz(35), [
    [1, 1, 6],
    [1.006, 0.6, 5],
    [1.49, 0.3, 3],
    [2.01, 0.4, 3.4],
    [2.62, 0.16, 1.8],
    [3.24, 0.12, 1.4],
    [4.4, 0.06, 0.8],
  ]);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    out[i] *= (1 - 0.45 * exp(-9 * t)) * min(1, t * 160);
  }
  return fadeTail(level(out), 1.2);
}
/** Gabbang: bamboo keys over a wooden trough. Dry, round and quick. */
function gabbang(note) {
  const out = new Float32Array(floor(RATE * 0.9));
  const freq = hertz(note);
  const ring = (260 / freq) ** 0.4;
  modes(out, freq, [
    [1, 1, 0.85 * ring],
    [1.003, 0.3, 0.5 * ring],
    [3.93, 0.26, 0.16],
    [9.3, 0.09, 0.05],
  ]);
  const noise = noiseSource(note * 41);
  const knock = biquad("band", 720, 1.1);
  for (let i = 0; i < RATE * 0.05; i++)
    out[i] += 0.8 * knock(noise() * exp((-120 * i) / RATE));
  soften(out, 0.0015);
  return fadeTail(level(out, 0.18), 0.2);
}
export function soften(out, seconds) {
  const n = floor(RATE * seconds);
  for (let i = 0; i < n; i++) out[i] *= 0.5 - 0.5 * cos((Math.PI * i) / n);
}

// ----- held sounds -----
// One loop of L seconds holds whole cycles of everything in it: pitch, vibrato
// and breath are all multiples of 1/L. The last sample leads into the first.
function ensemble(freq, seconds, players, shape, seed, rate) {
  const n = round(rate * seconds);
  const out = new Float32Array(n);
  const chance = noiseSource(seed);
  const grid = (hz) => max(1, round(hz * seconds)) / seconds;
  const top = min(6800, rate * 0.23);
  for (let p = 0; p < players.count; p++) {
    const spread = players.count > 1 ? (2 * p) / (players.count - 1) - 1 : 0;
    const f = grid(freq * 2 ** ((spread * players.cents) / 1200));
    const sway = grid(players.vibrato * (1 + 0.13 * chance()));
    const depth =
      (f * (2 ** ((players.depth * (1 + 0.3 * chance())) / 1200) - 1)) / sway;
    const swell = grid(0.4 + 0.3 * abs(chance()));
    const [p0, p1, p2] = [chance() * 3, chance() * 3, chance() * 3];
    const count = min(64, floor(top / f));
    const amps = new Float32Array(count);
    for (let h = 0; h < count; h++) amps[h] = shape(f * (h + 1), h + 1);
    // Random but fixed phases keep the wave from peaking all at once.
    const cr = new Float32Array(count),
      ci = new Float32Array(count);
    for (let h = 0; h < count; h++) {
      const a = chance() * Math.PI;
      cr[h] = amps[h] * cos(a);
      ci[h] = amps[h] * sin(a);
    }
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const phase = TAU * f * t + depth * sin(TAU * sway * t + p0) + p1;
      const re = cos(phase),
        im = sin(phase);
      // Horner's rule walks every harmonic with one complex multiply each.
      let x = 0,
        y = 0;
      for (let h = count - 1; h >= 0; h--) {
        const nx = (x + cr[h]) * re - (y + ci[h]) * im;
        y = (x + cr[h]) * im + (y + ci[h]) * re;
        x = nx;
      }
      out[i] += y * (1 + 0.14 * sin(TAU * swell * t + p2));
    }
  }
  return out;
}
/** Looping noise: filters run around the ring once to settle, then record. */
export function noiseRing(seconds, rate, seed, ...filters) {
  const n = round(rate * seconds);
  const noise = noiseSource(seed);
  const raw = Float32Array.from({ length: n }, noise);
  const out = new Float32Array(n);
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0; i < n; i++) {
      let v = raw[i];
      for (const f of filters) v = f(v);
      out[i] = v;
    }
  return out;
}
const peak = (f, centre, width, gain) =>
  gain / (1 + ((f - centre) / width) ** 2);
const mix = (out, extra, gain) => {
  for (let i = 0; i < out.length; i++) out[i] += extra[i] * gain;
  return out;
};

const OOH = [
  [370, 90, 1],
  [780, 110, 0.36],
  [2500, 200, 0.03],
];
const AHH = [
  [690, 130, 1],
  [1130, 140, 0.55],
  [2650, 220, 0.13],
  [3500, 260, 0.07],
];
/** Six singers on one vowel. */
function choir(note, vowel) {
  const tract = (f, h) => {
    let a = 0.02;
    for (const [c, w, g] of vowel) a += peak(f, c, w, g);
    return (a + 0.3 * peak(f, hertz(note), 40, 1)) / h ** 0.9;
  };
  const out = ensemble(
    hertz(note),
    3.2,
    { count: 6, cents: 11, vibrato: 5, depth: 14 },
    tract,
    note * 83,
    HALF,
  );
  level(out, 0.2, HALF);
  const air = noiseRing(3.2, HALF, note * 7, biquad("band", 1400, 0.7, HALF));
  return level(mix(out, air, 0.018), 0.2, HALF);
}
/** A small section of low strings, bow hair included. */
function bowed(note) {
  const body = (f, h) =>
    (0.32 +
      peak(f, 105, 40, 0.5) +
      peak(f, 230, 70, 0.7) +
      peak(f, 440, 130, 0.5) +
      peak(f, 1150, 380, 0.4)) /
    (h ** 1.05 * (1 + (f / 2300) ** 2));
  const out = ensemble(
    hertz(note),
    3.6,
    { count: 3, cents: 7, vibrato: 4.7, depth: 9 },
    body,
    note * 61,
    HALF,
  );
  level(out, 0.2, HALF);
  const hair = noiseRing(3.6, HALF, note * 5, biquad("band", 1900, 0.8, HALF));
  return level(mix(out, hair, 0.02), 0.2, HALF);
}
/** Bamboo flute: nearly a sine, with breath around it. */
function flute(note) {
  const freq = hertz(note);
  const gains = [0, 1, 0.3, 0.17, 0.05, 0.025];
  const out = ensemble(
    freq,
    2.8,
    { count: 1, cents: 0, vibrato: 4.9, depth: 11 },
    (_f, h) => gains[h] || 0,
    note * 19,
    RATE,
  );
  level(out);
  const breath = noiseRing(2.8, RATE, note * 3, biquad("band", freq * 2, 0.9));
  return level(mix(out, breath, 0.05));
}

// ----- skin and seed -----
const SKIN = [1, 1.594, 2.136, 2.296, 2.653, 2.918, 3.156, 3.501];
function drum(length, freq, { bend, fall, bite, tone, seed, open = 1 }) {
  const out = new Float32Array(floor(RATE * length));
  const noise = noiseSource(seed);
  const slap = biquad("band", tone, 0.8);
  const phases = SKIN.map(() => 0);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    // A struck skin starts sharp and settles as it relaxes.
    const f = freq * (1 + bend * exp(-34 * t));
    let v = 0;
    for (let m = 0; m < SKIN.length; m++) {
      phases[m] += (TAU * f * SKIN[m]) / RATE;
      v +=
        (sin(phases[m]) * exp((-6.9 * t * (1 + 0.75 * m)) / fall)) /
        (1 + m * 1.6 * open);
    }
    out[i] = (v + bite * slap(noise()) * exp(-95 * t)) * min(1, t * 900);
  }
  return fadeTail(level(out, 0.24), length * 0.3);
}
function shaker(length, peakAt, seed) {
  const out = new Float32Array(floor(RATE * length));
  const noise = noiseSource(seed);
  const seeds = biquad("band", 6200, 0.9),
    husk = biquad("high", 3000, 0.7);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const env =
      t < peakAt ? (t / peakAt) ** 2 : exp((-5 * (t - peakAt)) / length);
    out[i] = husk(seeds(noise())) * env;
  }
  return fadeTail(level(out, 0.1), length * 0.4);
}

/** The room: a wooden hall with open windows, 2.5 s, as a stereo response.
 * A convolver needs it at the audio context's own rate. @param {number} rate */
export function room(rate) {
  const n = floor(rate * 2.5);
  return [101, 211].map((seed, side) => {
    const out = new Float32Array(n);
    const noise = noiseSource(seed);
    const cut = biquad("high", 170, 0.7, rate);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      // Air and wood take the treble first.
      low += (0.1 + 0.62 * exp(-3.2 * t)) * (noise() - low);
      const bloom = min(1, t * 24);
      out[i] = cut(low) * bloom * exp(-3.1 * t) * 0.55;
    }
    [0.011, 0.019, 0.027, 0.036, 0.047, 0.061].forEach((t, k) => {
      const at = floor((t + side * 0.0023 * (1 + (k % 3))) * rate);
      const g = (k % 2 ? -0.42 : 0.5) * exp(-14 * t);
      for (let j = 0; j < 24; j++) out[at + j] += g * exp(-j / 6);
    });
    return fadeTail(out, 0.5);
  });
}

const steps = (from, to, by) =>
  Array.from({ length: floor((to - from) / by) + 1 }, (_, i) => from + i * by);
const zones = (make, notes, loop = false, rate = RATE) =>
  notes.map((note) => () => ({ note, loop, rate, data: make(note) }));
const single = (make) => zones(make, [60]);

/**
 * Every instrument, as lists of functions that each make one sampled note.
 * A note plays from the nearest sample, never more than two or three semitones away.
 */
export const ORCHESTRA = {
  dum: single(() =>
    drum(0.95, 74, { bend: 0.16, fall: 0.8, bite: 0.5, tone: 420, seed: 3 }),
  ),
  boom: single(() =>
    drum(1.7, 47, { bend: 0.24, fall: 1.5, bite: 0.4, tone: 200, seed: 5 }),
  ),
  tek: single(() =>
    drum(0.3, 235, {
      bend: 0.03,
      fall: 0.2,
      bite: 1.4,
      tone: 2300,
      seed: 7,
      open: 0.35,
    }),
  ),
  brush: single(() =>
    drum(0.24, 150, { bend: 0.02, fall: 0.12, bite: 1.2, tone: 1100, seed: 9 }),
  ),
  shaker: single(() => shaker(0.16, 0.022, 13)),
  bell: zones(bell, steps(62, 97, 5)),
  guitar: zones(guitar, steps(38, 86, 4)),
  bandurria: zones(bandurria, steps(54, 90, 4)),
  kulintang: zones(kulintang, steps(54, 84, 5)),
  gabbang: zones(gabbang, steps(50, 86, 5)),
  agung: single(agung),
  piano: zones(piano, steps(33, 93, 5)),
  flute: zones(flute, steps(59, 89, 5), true),
  bowed: zones(bowed, steps(26, 71, 5), true, HALF),
  ooh: zones((note) => choir(note, OOH), steps(48, 78, 5), true, HALF),
  ahh: zones((note) => choir(note, AHH), steps(53, 83, 5), true, HALF),
};

/** The sample closest in pitch to a written note. @param {{note:number}[]} list */
export function nearest(list, note) {
  let best = list[0];
  for (const zone of list)
    if (abs(zone.note - note) < abs(best.note - note)) best = zone;
  return best;
}
