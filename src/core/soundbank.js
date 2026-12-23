// Everything the game plays besides the score: gestures for powers and story
// moments, the voices, and the sounds of clouds and creatures. Built from the
// same instruments as the music, in D major, so a chime always fits the bar it
// lands in. Runs in a worker; see soundWorker.js.
import {
  ORCHESTRA,
  RATE,
  biquad,
  fadeTail,
  level,
  modes,
  nearest,
  noiseRing,
  noiseSource,
  room,
  soften,
} from "./instruments.js";

const TAU = Math.PI * 2;
const { sin, cos, min, max, floor, round } = Math;
const samples = (seconds) => new Float32Array(round(RATE * seconds));

// ----- instruments, made once each when first needed -----
const made = new Map();
function zone(name, index) {
  const key = name + index;
  if (!made.has(key)) made.set(key, ORCHESTRA[name][index]());
  return made.get(key);
}
// Sample notes by instrument, so a cue only builds the ones it plays.
const RANGES = {
  bell: [62, 5],
  guitar: [38, 4],
  bandurria: [54, 4],
  kulintang: [54, 5],
  gabbang: [50, 5],
  piano: [33, 5],
  flute: [59, 5],
  bowed: [26, 5],
  ooh: [48, 5],
  ahh: [53, 5],
};
function zoneFor(name, note) {
  const range = RANGES[name];
  if (!range) return zone(name, 0);
  const notes = ORCHESTRA[name].map((_, index) => ({
    index,
    note: range[0] + index * range[1],
  }));
  return zone(name, nearest(notes, note).index);
}

// ----- drawing tools -----
function play(out, name, start, note, gain, length = 9, attack = 0) {
  const sound = zoneFor(name, note);
  const step =
    (RANGES[name] ? 2 ** ((note - sound.note) / 12) : 1) * (sound.rate / RATE);
  const data = sound.data;
  const size = data.length;
  const from = floor(start * RATE);
  let n = min(out.length - from, floor(length * RATE));
  if (!sound.loop) n = min(n, floor((size - 1) / step));
  // Held sounds start mid-wave, so they always need a moment to speak.
  const rise = max(1, (sound.loop ? max(attack, 0.03) : attack) * RATE);
  const fall = min(n, RATE * (sound.loop ? 0.3 : 0.06));
  for (let i = 0; i < n; i++) {
    const x = (i * step) % size;
    const j = floor(x);
    const next = data[j + 1 === size ? 0 : j + 1];
    const env = min(1, i / rise) * min(1, (n - i) / fall);
    out[from + i] += (data[j] + (next - data[j]) * (x - j)) * gain * env;
  }
}
// Moving air: noise through a band that glides from one pitch to another.
function air(out, start, length, low, high, gain, shape = 0.3, seed = 77) {
  const from = floor(start * RATE);
  const n = min(out.length - from, floor(length * RATE));
  const noise = noiseSource(seed + n);
  let band = 0,
    lowpass = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const f = 2 * sin((Math.PI * low * (high / low) ** u) / RATE);
    // State-variable filter: stable while its pitch moves.
    lowpass += f * band;
    band += f * (noise() - lowpass - 0.75 * band);
    const env =
      u < shape
        ? sin((Math.PI * u) / (2 * shape)) ** 2
        : cos((Math.PI * (u - shape)) / (2 - 2 * shape)) ** 2;
    out[from + i] += band * env * gain;
  }
}
function glide(out, start, length, low, high, gain) {
  const from = floor(start * RATE);
  const n = min(out.length - from, floor(length * RATE));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    phase += (TAU * low * (high / low) ** u) / RATE;
    out[from + i] += sin(phase) * gain * min(1, i / 400) * (1 - u) ** 2;
  }
}

// ----- gestures -----
// [seconds, loudness, how to play it]. "Carry the sun" is A D E A; whatever
// ends or falls answers with the same steps upside down, D A G D.
const CARRY = [69, 74, 76, 81];
const LET_GO = [74, 69, 67, 62];
const CUES = {
  jump: [0.22, 0.03, (c) => c.air(0, 0.2, 320, 900, 1)],
  double: [
    0.5,
    0.036,
    (c) => {
      c.air(0, 0.26, 500, 1500, 1);
      c.play("bell", 0.02, 81, 0.5);
    },
  ],
  dash: [0.4, 0.07, (c) => c.air(0, 0.38, 1500, 240, 1, 0.14)],
  ray: [
    0.24,
    0.04,
    (c) => {
      c.glide(0, 0.22, 158, 420, 0.4);
      c.air(0, 0.2, 600, 1600, 0.5);
    },
  ],
  burst: [
    0.4,
    0.13,
    (c) => {
      c.play("dum", 0, 60, 1);
      c.air(0, 0.3, 1300, 300, 0.9, 0.08);
    },
  ],
  hit: [0.09, 0.03, (c) => c.play("gabbang", 0, 86, 0.6)],
  // A creature set free: its light climbs, and the air follows it up.
  freed: [
    1.35,
    0.052,
    (c) => {
      [74, 78, 81, 86, 88, 93].forEach((note, i) =>
        c.play("bell", i * 0.062, note, 0.62 - 0.07 * i),
      );
      c.air(0, 1, 700, 5200, 0.34, 0.55);
      c.play("ooh", 0, 74, 0.3, 1.1, 0.3);
    },
  ],
  nova: [
    1.5,
    0.15,
    (c) => {
      c.play("boom", 0, 60, 1);
      c.air(0, 1.1, 260, 3200, 0.7, 0.16);
      c.run("bandurria", [62, 69, 74, 78, 81, 86], 0.05, 0.6);
      c.play("ahh", 0, 74, 0.5, 1.2, 0.08);
    },
  ],
  stasis: [
    1.6,
    0.085,
    (c) => {
      c.run("bell", [93, 90, 88, 83, 81, 76], 0.085, 0.8);
      c.air(0, 1.2, 5200, 900, 0.3, 0.1);
      c.play("flute", 0, 81, 0.18, 1.2, 0.2);
    },
  ],
  surge: [
    1.1,
    0.12,
    (c) => {
      c.run("bandurria", [57, 62, 64, 69, 74, 76, 81], 0.045, 0.9);
      c.play("tek", 0, 60, 0.5);
      c.play("tek", 0.09, 60, 0.4);
      c.air(0, 0.5, 900, 4200, 0.4, 0.1);
    },
  ],
  ready: [0.9, 0.045, (c) => c.run("bell", [81, 86], 0.09, 1)],
  upgrade: [
    2,
    0.085,
    (c) => {
      c.run("guitar", CARRY, 0.13, 0.9);
      c.run("bell", CARRY, 0.13, 0.7);
      c.play("piano", 0.39, 62, 0.5);
    },
  ],
  win: [
    5,
    0.13,
    (c) => {
      c.run("bandurria", CARRY, 0.24, 0.8);
      c.run("piano", CARRY, 0.24, 0.7);
      c.play("agung", 0.72, 60, 0.8);
      for (const [i, note] of [50, 57, 62, 66, 69, 74].entries())
        c.play("piano", 0.72 + i * 0.03, note, 0.6);
      for (const note of [62, 69, 78]) c.play("ahh", 0.72, note, 0.3, 3.8, 0.5);
      c.run("bell", [86, 88, 93], 0.2, 0.5, 1.1);
    },
  ],
  loss: [
    3.4,
    0.075,
    (c) => {
      c.run("piano", LET_GO, 0.42, 0.9);
      c.play("bowed", 1.1, 38, 0.6, 2.2, 0.5);
      c.play("ooh", 1.26, 57, 0.35, 2, 0.6);
    },
  ],
  menu: [0.4, 0.04, (c) => c.play("guitar", 0, 74, 1)],
  gate: [
    1,
    0.085,
    (c) => {
      c.run("kulintang", [76, 81, 88], 0.055, 0.8);
      c.air(0, 0.5, 700, 2600, 0.3);
    },
  ],
  launch: [
    1.2,
    0.12,
    (c) => {
      c.play("dum", 0, 60, 0.9);
      c.air(0, 1.1, 260, 3600, 0.9, 0.4);
      c.run("bandurria", [62, 66, 69, 74, 78, 81, 86], 0.075, 0.55);
    },
  ],
  smash: [
    1.4,
    0.2,
    (c) => {
      for (const t of [0, 0.28]) {
        c.play("boom", t, 60, 1);
        c.air(t, 0.5, 900, 140, 0.8, 0.05);
      }
    },
  ],
  shatter: [
    1,
    0.09,
    (c) => {
      c.play("tek", 0, 60, 0.7);
      c.run("bell", [98, 93, 90, 88, 86, 81], 0.028, 0.7);
      c.play("shaker", 0.02, 60, 0.9);
    },
  ],
  full: [
    1.6,
    0.09,
    (c) => {
      c.run("kulintang", CARRY, 0.075, 0.8);
      c.play("ahh", 0.1, 81, 0.35, 1.3, 0.2);
    },
  ],
  sunrise: [
    1.5,
    0.12,
    (c) => {
      c.air(0, 1.4, 160, 4200, 0.8, 0.8);
      c.run("bandurria", [50, 57, 62, 66, 69, 74, 78, 81, 86], 0.1, 0.6);
      c.play("ahh", 0, 69, 0.6, 1.5, 1);
      c.play("bowed", 0, 38, 0.6, 1.5, 0.8);
    },
  ],
  sunfall: [
    3,
    0.2,
    (c) => {
      c.play("boom", 0, 60, 1);
      c.play("boom", 0.1, 60, 0.7);
      c.play("agung", 0.02, 60, 0.8);
      c.air(0, 1.8, 3800, 160, 0.9, 0.03);
      for (const note of [50, 57, 66, 76]) c.play("piano", 0.12, note, 0.5);
      c.run("bell", [93, 88, 86, 81], 0.09, 0.4);
    },
  ],
  guard: [
    0.5,
    0.06,
    (c) => {
      c.air(0, 0.4, 420, 2400, 0.8, 0.2);
      c.play("kulintang", 0, 69, 0.4);
    },
  ],
  block: [
    0.5,
    0.11,
    (c) => {
      c.play("brush", 0, 60, 0.9);
      c.play("kulintang", 0, 62, 0.7);
    },
  ],
  perfect: [
    1.4,
    0.12,
    (c) => {
      c.play("dum", 0, 60, 0.9);
      c.run("kulintang", [74, 81, 86], 0.055, 0.8);
      c.air(0, 0.7, 500, 3800, 0.5, 0.1);
    },
  ],
  overdrive: [
    1.4,
    0.11,
    (c) => {
      c.play("dum", 0, 60, 0.9);
      c.play("dum", 0.15, 60, 0.6);
      c.run("bandurria", [57, 62, 64, 69, 74, 76, 81], 0.07, 0.8);
      c.play("ahh", 0.4, 69, 0.4, 0.9, 0.3);
    },
  ],
  trophy: [
    2,
    0.08,
    (c) => {
      c.run("bell", CARRY, 0.1, 0.8);
      for (const note of [62, 69, 74]) c.play("piano", 0.3, note, 0.5);
    },
  ],
  // What the Hush does before each kind of attack.
  breaker: [
    1,
    0.12,
    (c) => {
      c.play("brush", 0, 60, 0.7);
      c.play("bowed", 0, 38, 0.8, 0.9, 0.5);
      c.play("bowed", 0.1, 45, 0.6, 0.8, 0.5);
      c.air(0.1, 0.8, 220, 1100, 0.7, 0.8);
    },
  ],
  jets: [
    0.75,
    0.09,
    (c) => {
      for (let i = 0; i < 3; i++) {
        c.air(0.14 * i, 0.2, 2600, 900, 0.9, 0.1);
        c.play("gabbang", 0.14 * i, 83, 0.7);
      }
    },
  ],
  geyser: [
    1.3,
    0.12,
    (c) => {
      [0, 0.3, 0.55, 0.75, 0.9].forEach((t, i) => {
        c.play("gabbang", t, [50, 57, 62, 69, 74][i], 0.9);
        c.play("brush", t, 60, 0.4);
      });
      c.air(0, 1.15, 200, 1800, 0.6, 0.9);
    },
  ],
  phase: [
    2.6,
    0.15,
    (c) => {
      c.play("agung", 0, 60, 1);
      c.play("boom", 0, 60, 0.7);
      c.run("bowed", [62, 57, 55, 50], 0.22, 0.5);
    },
  ],
  // Story moments.
  chapter: [
    5,
    0.075,
    (c) => {
      c.play("agung", 0, 60, 0.55);
      c.run("piano", [57, 62, 64, 69], 0.44, 0.8, 0.35);
      c.play("ooh", 1.5, 62, 0.35, 3, 0.9);
      c.play("bell", 1.75, 81, 0.3);
    },
  ],
  // A wick catches, then three warm notes for whoever it was lit for.
  lantern: [
    2.8,
    0.075,
    (c) => {
      c.air(0, 0.28, 3200, 700, 0.5, 0.06);
      c.run("guitar", [62, 69, 74], 0.13, 0.8, 0.16);
      c.run("bell", [81, 86], 0.24, 0.45, 0.42);
      c.play("ooh", 0.2, 66, 0.35, 2.2, 0.6);
    },
  ],
  choice: [
    1.8,
    0.05,
    (c) => {
      c.play("piano", 0, 69, 0.8);
      c.play("piano", 0.16, 76, 0.7);
      c.play("bell", 0.16, 88, 0.2);
    },
  ],
  dawn: [
    6,
    0.13,
    (c) => {
      c.play("bowed", 0, 38, 0.7, 5.6, 2);
      for (const [i, note] of [50, 57, 62, 66, 69, 74, 78, 81, 86].entries())
        c.play("guitar", 0.4 + i * 0.14, note, 0.35 + i * 0.04);
      for (const note of [57, 62, 69, 74, 78])
        c.play("ahh", 0.2, note, 0.32, 5.6, 1.9);
      c.play("agung", 1.7, 60, 0.7);
      c.run("bell", CARRY, 0.26, 0.6, 1.75);
      c.air(0, 2.6, 300, 4800, 0.35, 0.75);
    },
  ],
  // Stepping into the clouds, and being carried out of them.
  cloud: [
    0.9,
    0.06,
    (c) => {
      c.air(0, 0.75, 900, 260, 1, 0.12);
      c.play("ooh", 0, 62, 0.35, 0.8, 0.15);
    },
  ],
  updraft: [
    2.4,
    0.085,
    (c) => {
      c.air(0, 2.2, 240, 2600, 1, 0.5);
      c.run("bell", [62, 69, 74, 76, 81, 86], 0.19, 0.5, 0.1);
      c.play("ooh", 0, 69, 0.5, 2.2, 0.8);
      c.play("flute", 0.3, 81, 0.12, 1.6, 0.6);
    },
  ],
};
function cue([length, loudness, write]) {
  const out = samples(length);
  write({
    play: (...args) => play(out, ...args),
    air: (...args) => air(out, ...args),
    glide: (...args) => glide(out, ...args),
    run: (name, notes, gap, gain, start = 0) =>
      notes.forEach((note, i) => play(out, name, start + i * gap, note, gain)),
  });
  return fadeTail(level(out, loudness), min(0.6, length * 0.3));
}

// ----- voices -----
// Wordless syllables. A buzz from the throat runs through three resonances
// that open from a closed mouth to a vowel and settle again.
const VOWELS = {
  a: [760, 1250, 2700],
  e: [520, 1850, 2600],
  i: [330, 2250, 3000],
  o: [470, 920, 2600],
  u: [350, 790, 2400],
};
const SPEAKERS = {
  renae: { hz: 212, size: 1, length: 0.16, breath: 0.05, says: "aeoaie" },
  ember: { hz: 415, size: 1.34, length: 0.115, breath: 0.03, says: "iaeiou" },
  sinag: { hz: 122, size: 0.86, length: 0.19, breath: 0.05, says: "aouoea" },
  basti: { hz: 158, size: 0.88, length: 0.165, breath: 0.03, says: "ouoauo" },
  hush: { hz: 66, size: 0.78, length: 0.46, breath: 0.85, says: "uouauo" },
};
function syllable(who, vowel, index) {
  const { hz, size, length, breath } = SPEAKERS[who];
  const out = samples(length * (1 + 0.12 * ((index % 3) - 1)) + 0.05);
  const n = out.length;
  const noise = noiseSource(index * 911 + hz);
  const shapes = VOWELS[vowel].map((f) => f * size);
  const mouth = [250, 950, 2300].map((f) => f * size);
  const wet = shapes.map((f, i) => biquad("band", f, [4, 7, 8][i]));
  const count = min(40, floor(5200 / hz));
  const gains = new Float32Array(count + 1);
  // Alternate little rises and falls so a line sounds spoken.
  const lean = [0.05, -0.07, 0.02, -0.04, 0.08, -0.05][index % 6];
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    if (i % 64 === 0) {
      const open = min(1, u * 5) * (1 - 0.35 * max(0, u - 0.7) * 3);
      for (let h = 1; h <= count; h++) {
        let a = 0.015;
        for (let k = 0; k < 3; k++) {
          const f = mouth[k] + (shapes[k] - mouth[k]) * open;
          const width = [85, 120, 190][k] * size;
          a += [1, 0.42, 0.13][k] / (1 + ((h * hz - f) / width) ** 2);
        }
        gains[h] = a / h ** 0.75;
      }
    }
    const pitch =
      hz * (1 + lean * (u - 0.3) + 0.004 * sin(TAU * 5.4 * (i / RATE)));
    phase += (TAU * pitch) / RATE;
    let v = 0;
    for (let h = 1; h <= count; h++) v += gains[h] * sin(h * phase);
    const hiss = noise();
    const airy = wet[0](hiss) + 0.6 * wet[1](hiss) + 0.25 * wet[2](hiss);
    const env =
      min(1, (u * n) / (RATE * (breath > 0.5 ? 0.12 : 0.022))) ** 1.5 *
      cos((Math.PI / 2) * max(0, (u - 0.35) / 0.65)) ** 1.6;
    out[i] = (v * (1 - 0.55 * breath) + airy * breath * 5) * env;
  }
  if (who === "ember")
    modes(out, 1660, [
      [1, 0.35, 0.22],
      [2.76, 0.1, 0.1],
    ]);
  if (who === "sinag")
    modes(out, 236, [
      [1, 0.9, 0.09],
      [2.7, 0.35, 0.04],
    ]);
  const hood = biquad("low", who === "hush" ? 1500 : 3600 * size, 0.6);
  for (let i = 0; i < n; i++) out[i] = hood(out[i]);
  soften(out, 0.004);
  return fadeTail(level(out, 0.1), 0.05);
}

// ----- clouds, air and creatures -----
function wind(side) {
  const seconds = 16;
  // Half the rate is plenty for sound this low.
  const half = RATE / 2;
  const bands = [
    [190, 0.7, 1],
    [420, 1.1, 0.62],
    [900, 1.6, 0.2],
    [1900, 1.8, 0.05],
  ].map(([f, q, gain], i) => ({
    gain,
    data: level(
      noiseRing(
        seconds,
        half,
        31 + side * 17 + i * 7,
        biquad("band", f, q, half),
      ),
      0.2,
      half,
    ),
    turns: 1 + i,
    phase: side * 1.7 + i * 2.1,
  }));
  const out = new Float32Array(round(half * seconds));
  for (let i = 0; i < out.length; i++) {
    const u = i / out.length;
    for (const { gain, data, turns, phase } of bands)
      out[i] +=
        data[i] *
        gain *
        (0.62 +
          0.26 * sin(TAU * turns * u + phase) +
          0.12 * sin(TAU * (turns + 3) * u + phase * 2));
  }
  return level(out, 0.13, half);
}
function puff(length, low, high, thump, seed, loudness) {
  const out = samples(length);
  air(out, 0, length, high, low, 1, 0.16, seed);
  if (thump) glide(out, 0, length * 0.6, thump, thump * 0.7, 0.35);
  return fadeTail(level(out, loudness), length * 0.4);
}
function murmur(index) {
  const out = samples(0.55);
  const body = syllable("hush", "ouu"[index], index);
  for (let i = 0; i < out.length && i < body.length; i++) out[i] = body[i];
  play(out, "bowed", 0, 38 + index * 5, 0.3, 0.45, 0.12);
  return fadeTail(level(out, 0.12), 0.2);
}
function farBell(note) {
  const out = samples(4);
  play(out, "kulintang", 0, note, 1);
  play(out, "bell", 0.01, note - 12, 0.7);
  play(out, "bell", 0.62, note + 7, 0.3);
  const haze = biquad("low", 1500, 0.6);
  for (let i = 0; i < out.length; i++) out[i] = haze(out[i]);
  return fadeTail(level(out, 0.1), 1.6);
}
const FOLEY = {
  "cloud-wind": () => [wind(0), wind(1)],
  "cloud-step-1": () => [puff(0.24, 260, 760, 92, 1, 0.1)],
  "cloud-step-2": () => [puff(0.26, 230, 680, 84, 2, 0.1)],
  "cloud-step-3": () => [puff(0.23, 290, 840, 98, 3, 0.1)],
  "puff-1": () => [puff(0.15, 420, 1500, 150, 4, 0.12)],
  "puff-2": () => [puff(0.17, 380, 1300, 135, 5, 0.12)],
  "puff-3": () => [puff(0.14, 460, 1700, 165, 6, 0.12)],
  gust: () => [puff(0.42, 380, 1900, 0, 7, 0.13)],
  billow: () => {
    const out = samples(1.1);
    air(out, 0, 1, 1300, 180, 1, 0.07, 8);
    play(out, "boom", 0, 60, 0.7);
    return [fadeTail(level(out, 0.2), 0.4)];
  },
  sigh: () => {
    const out = samples(0.95);
    air(out, 0, 0.9, 500, 2600, 1, 0.35, 9);
    return [fadeTail(level(out, 0.09), 0.3)];
  },
  "murmur-1": () => [murmur(0)],
  "murmur-2": () => [murmur(1)],
  "murmur-3": () => [murmur(2)],
  "far-bell-1": () => [farBell(69)],
  "far-bell-2": () => [farBell(74)],
  "far-bell-3": () => [farBell(66)],
};

const VOICES_EACH = 6;

/**
 * Build the whole bank, one piece per step, most urgent first.
 * @param {number} contextRate Sample rate of the audio context that will play it (Hz).
 * @returns {Generator<{ kind: "clip" | "zone" | "room" | "done", name?: string,
 *   note?: number, loop?: boolean, rate?: number, channels?: Float32Array[] }>}
 */
export function* buildSounds(contextRate) {
  const clip = (name, channels, rate = RATE) => ({
    kind: "clip",
    name,
    rate,
    channels,
  });
  function* players(names) {
    for (const name of names)
      for (let i = 0; i < ORCHESTRA[name].length; i++) {
        const { note, loop, rate, data } = zone(name, i);
        yield { kind: "zone", name, note, loop, rate, channels: [data] };
      }
  }
  for (const name of Object.keys(FOLEY))
    yield clip(name, FOLEY[name](), name === "cloud-wind" ? RATE / 2 : RATE);
  // The band for the title theme, then the room, which lets the music start.
  const first = ["guitar", "piano", "bowed", "ooh", "flute", "bell"];
  yield* players(first);
  yield { kind: "room", rate: contextRate, channels: room(contextRate) };
  for (const who of Object.keys(SPEAKERS))
    for (let i = 0; i < VOICES_EACH; i++)
      yield clip(`voice-${who}-${i}`, [
        syllable(who, SPEAKERS[who].says[i], i),
      ]);
  for (const name of Object.keys(CUES))
    yield clip("cue-" + name, [cue(CUES[name])]);
  yield* players(
    Object.keys(ORCHESTRA).filter((name) => !first.includes(name)),
  );
  yield { kind: "done" };
}
