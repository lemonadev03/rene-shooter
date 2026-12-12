// One chord per bar. Rows are a bass note and four close-voiced keys,
// followed by the melody as [sixteenth, MIDI note] pairs.
const songs = [
  {
    // Sunbreak Bay — D major, a swung island groove.
    bpm: 108,
    swing: 0.11,
    chords: [
      [38, 57, 61, 66, 69],
      [35, 57, 62, 66, 73],
      [31, 59, 62, 66, 69],
      [33, 55, 61, 66, 71],
    ],
    tune: [
      [0, 78, 3, 81, 6, 83, 10, 81, 14, 76],
      [1, 78, 6, 74, 9, 71, 12, 73],
      [0, 74, 3, 78, 7, 81, 10, 83, 13, 85],
      [2, 81, 6, 78, 9, 76],
    ],
    answer: [
      [2, 74, 5, 76, 8, 78, 11, 81],
      [0, 83, 5, 81, 8, 78],
      [2, 74, 5, 71, 9, 69, 14, 71],
      [1, 73, 6, 76, 11, 81],
    ],
    bass: [0, 6, 10, 14],
    kicks: [0, 6, 8, 14],
    keys: [2, 6, 11, 14],
  },
  {
    // Driftwood Docks — rounder electric piano, a laid-back ii–V.
    bpm: 115,
    swing: 0.17,
    chords: [
      [33, 55, 60, 64, 71],
      [38, 54, 60, 64, 69],
      [31, 54, 59, 62, 69],
      [40, 55, 59, 62, 66],
    ],
    tune: [
      [1, 76, 4, 79, 7, 81, 11, 83],
      [2, 81, 5, 78, 10, 74, 14, 76],
      [0, 79, 6, 78, 9, 74, 12, 71],
      [3, 74, 7, 76, 14, 79],
    ],
    answer: [
      [0, 81, 6, 76, 9, 72],
      [1, 74, 4, 76, 8, 78, 11, 81],
      [2, 83, 7, 79, 10, 74, 13, 71],
      [0, 76, 6, 71, 11, 67],
    ],
    bass: [0, 3, 7, 10, 12],
    kicks: [0, 7, 10],
    keys: [0, 7, 10],
  },
  {
    // Neon Atoll — straight sixteenths over a minor turnaround.
    bpm: 132,
    swing: 0,
    chords: [
      [30, 57, 61, 64, 68],
      [38, 57, 61, 66, 69],
      [35, 57, 62, 66, 71],
      [37, 56, 59, 65, 68],
    ],
    tune: [
      [0, 78, 3, 73, 6, 76, 8, 78, 11, 81, 14, 80],
      [0, 78, 4, 73, 7, 74, 10, 76],
      [0, 78, 3, 74, 6, 71, 10, 73, 12, 74],
      [2, 73, 6, 68, 10, 71, 14, 77],
    ],
    answer: [
      [0, 81, 2, 80, 5, 78, 8, 76, 11, 73],
      [0, 74, 4, 78, 7, 81, 10, 85],
      [0, 83, 3, 81, 6, 78, 9, 74, 12, 71],
      [0, 73, 4, 77, 8, 80, 14, 77],
    ],
    bass: [0, 2, 6, 8, 10, 14],
    kicks: [0, 4, 8, 12],
    keys: [2, 6, 10, 14],
  },
];

const rate = 22050;
const tau = Math.PI * 2;
const { sin, exp } = Math;
const frequency = (note) => 440 * 2 ** ((note - 69) / 12);

// Generate a tiny set of one-shots once, without using the game's random stream.
let bank;
function instruments() {
  let seed = 7123;
  const noise = () => (seed = Math.imul(seed, 16807) | 0) / 2147483648;
  function sample(length, note, wave) {
    const samples = new Float32Array(Math.ceil(rate * length));
    const freq = tau * frequency(note);
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate;
      samples[i] = Math.min(1, t * 650, (length - t) * 65) * wave(t, t * freq);
    }
    return { samples, note };
  }
  let prev = 0;
  return {
    kick: sample(
      0.38,
      36,
      (t) => sin(tau * (51 * t + 2.7 * (1 - exp(-49 * t)))) * exp(-11 * t),
    ),
    rim: sample(
      0.2,
      60,
      (t, p) =>
        (sin(p * 0.76) + 0.37 * sin(p * 1.92)) * exp(-37 * t) +
        noise() * exp(-16 * t),
    ),
    hat: sample(0.11, 60, (t) => {
      const n = noise(),
        high = n - prev;
      prev = n;
      return high * exp(-41 * t);
    }),
    bass: sample(
      0.72,
      36,
      (t, p) =>
        (sin(p + 0.8 * exp(-20 * t) * sin(p)) +
          0.36 * sin(2 * p) +
          0.17 * sin(3 * p)) *
        exp(-4 * t),
    ),
    keys: sample(
      0.8,
      60,
      (t, p) =>
        sin(p + 0.95 * exp(-13 * t) * sin(2 * p)) *
        exp(-5 * t) *
        Math.min(1, t * 95),
    ),
    pan: sample(
      0.85,
      76,
      (t, p) =>
        (sin(p + 0.24 * sin(31 * t)) +
          0.29 * sin(p * 2.003) +
          0.29 * sin(p * 4.08) * exp(-35 * t)) *
        exp(-5 * t),
    ),
    pulse: sample(
      0.65,
      72,
      (t, p) =>
        (sin(p) +
          0.36 * sin(2.012 * p) +
          0.16 * sin(3 * p) +
          0.1 * sin(4.98 * p)) *
        exp(-6 * t),
    ),
  };
}

// Mix note tails into the beginning of each loop. The final 10 ms fade
// also avoids clicks when a staccato note ends before the sample decays.
function place(dest, sound, start, gain, note = sound.note, duration = 1.5) {
  const step = 2 ** ((note - sound.note) / 12);
  const data = sound.samples;
  const n = Math.floor(Math.min((data.length - 1) / step, duration * rate));
  let index = Math.round(start * rate) % dest.length;
  for (let i = 0; i < n; i++) {
    const x = i * step,
      j = x | 0;
    const sample = data[j] + (data[j + 1] - data[j]) * (x - j);
    dest[index] += sample * gain * Math.min(1, (n - i) / 220);
    if (++index === dest.length) index = 0;
  }
}

// The 8-bar backing, 12-bar lead and 4-bar pressure layer repeat together
// after 24 bars. Three sample-accurate looping sources, no per-note timers.
function arrange(a, arena) {
  const song = songs[arena];
  const bar = Math.round((rate * 240) / song.bpm);
  const step = bar / rate / 16;
  const kit = (bank ??= instruments());
  const loops = [8, 12, 4].map((n) => a.createBuffer(1, bar * n, rate));
  const [bed, lead, drive] = loops.map((b) => b.getChannelData(0));
  for (let b = 0; b < 12; b++) {
    const chord = song.chords[b % 4];
    const at = (i) => (16 * b + i + (i % 2 ? song.swing : 0)) * step;
    const tune = (b < 4 ? song.tune : song.answer)[b % 4];
    for (let i = 0; i < tune.length; i += 2) {
      if (b >= 8 && (i % 4 === 2 || b === 11)) continue; // Leave some space for the turnaround.
      const pitch = tune[i] - (b >= 8 ? 12 : 0);
      const mallet = arena === 2 ? kit.pulse : kit.pan;
      const start = at(tune[i]);
      place(lead, mallet, start, i === 0 ? 0.13 : 0.102, pitch, 0.49);
      place(lead, mallet, start + 3 * step, 0.027, pitch, 0.36);
    }
    if (b >= 8) continue;
    for (const i of song.kicks)
      place(bed, kit.kick, at(i), i === 0 ? 0.38 : 0.3);
    for (const i of [4, 12]) place(bed, kit.rim, at(i) + 0.007, 0.135, 60);
    for (let i = 0; i < 16; i += 2)
      place(bed, kit.hat, at(i), i % 4 ? 0.085 : 0.047, 60 + (i % 3));
    for (const i of song.bass) {
      const pitch =
        i === 10 ? chord[0] + 7 : i === 14 ? chord[0] + 12 : chord[0];
      place(bed, kit.bass, at(i), 0.19, pitch, (i === 0 ? 4 : 2) * step);
    }
    for (const i of song.keys) {
      for (let j = 1; j < 5; j++)
        place(
          bed,
          kit.keys,
          at(i) + j * 0.004,
          i === 2 ? 0.053 : 0.041,
          chord[j],
          step * (arena === 1 ? 4 : 1.4),
        );
    }
    if (b % 4 === 3)
      for (const i of [11, 14, 15])
        place(bed, kit.rim, at(i), 0.07, 62 + (i % 3));
    if (b === 7) place(bed, kit.kick, at(15), 0.18, 43);
    if (b >= 4) continue;
    for (let i = 1; i < 16; i += 2) {
      place(drive, kit.hat, at(i), i % 4 === 1 ? 0.07 : 0.043, 56 + (i % 4));
      place(
        drive,
        kit.pulse,
        at(i),
        i % 4 === 1 ? 0.078 : 0.052,
        chord[1 + (((i >> 1) + b) % 4)] + 12,
        step * 1.3,
      );
    }
    for (const i of [3, 9, 15]) place(drive, kit.rim, at(i), 0.083, 47);
  }
  return loops;
}

export function createScore(a, master) {
  const output = a.createGain();
  const level = 0.68;
  output.gain.value = level;
  output.connect(master);
  function duck() {
    const now = a.currentTime;
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(level * 0.45, now, 0.025);
    output.gain.setTargetAtTime(level, now + 0.29, 0.21);
  }
  let arena = -1,
    loops,
    mix,
    started = 0,
    offset = 0,
    intensity = -1;
  function stop(rewind = false) {
    if (mix) {
      const now = a.currentTime;
      offset = Math.max(0, now - started);
      for (const { src, gain } of mix) {
        gain.setTargetAtTime(0, now, 0.026);
        src.stop(now + 0.14);
      }
      mix = null;
    }
    if (rewind) offset = 0;
  }
  function play(next, pressure) {
    if (arena !== next) {
      stop(true);
      loops = arrange(a, next);
      arena = next;
    }
    if (!mix) {
      const when = a.currentTime + 0.015;
      started = when - offset;
      mix = loops.map((buffer, index) => {
        const src = a.createBufferSource();
        const bus = a.createGain();
        src.loop = true;
        src.buffer = buffer;
        bus.gain.value = 0;
        src.connect(bus);
        if (index === 0) bus.connect(output);
        else {
          const pan = a.createStereoPanner();
          pan.pan.value = index === 1 ? -0.24 : 0.29;
          bus.connect(pan).connect(output);
        }
        src.start(when, offset % buffer.duration);
        return { src, gain: bus.gain };
      });
      intensity = -1;
    }
    if (intensity !== pressure) {
      const now = a.currentTime;
      mix[0].gain.setTargetAtTime(pressure === 0 ? 0.29 : 0.59, now, 0.19);
      mix[1].gain.setTargetAtTime(pressure === 0 ? 0.44 : 0.57, now, 0.21);
      mix[2].gain.setTargetAtTime(0.18 * pressure, now, 0.37);
      intensity = pressure;
    }
  }
  function debug() {
    return {
      active: !!mix,
      arena,
      intensity: mix ? intensity : 0,
      bytes: loops?.reduce((total, b) => total + 4 * b.length, 0) ?? 0,
    };
  }
  return { play, stop, debug, duck };
}

// Bake each gesture to one reusable mono buffer. A chord, its echo, and the
// noise transient together cost a single mixer voice, even in a combo.
const gestures = {
  // Length in seconds, followed by the parts of the gesture.
  jump: [0.16, ({ sweep }) => sweep(0, 0.15, 195, 405, 0.11)],
  double: [
    0.28,
    ({ sweep }) => {
      sweep(0, 0.12, 310, 620, 0.11);
      sweep(0.065, 0.2, 465, 930, 0.06);
    },
  ],
  dash: [
    0.29,
    ({ sweep, note }) => {
      sweep(0, 0.25, 490, 64, 0.15);
      sweep(0.025, 0.15, 750, 96, 0.055);
      note("hat", 0, 42, 0.17);
    },
  ],
  ray: [0.22, ({ sweep }) => sweep(0, 0.19, 158, 480, 0.094)],
  burst: [
    0.35,
    ({ sweep, note }) => {
      note("kick", 0, 44, 0.34);
      sweep(0.008, 0.16, 350, 72, 0.19);
      sweep(0.045, 0.22, 482, 119, 0.07);
    },
  ],
  hit: [0.065, ({ sweep }) => sweep(0, 0.06, 1260, 780, 0.06)],
  kill: [0.32, ({ run }) => run([76, 81], 0.06, 0.14)],
  nova: [
    1,
    ({ run, sweep, note }) => {
      note("kick", 0, 32, 0.45);
      sweep(0, 0.49, 310, 38, 0.25);
      run([62, 69, 74, 78, 81], 0.056, 0.2);
    },
  ],
  stasis: [
    1.1,
    ({ run, sweep }) => {
      sweep(0, 0.65, 990, 248, 0.08);
      run([88, 83, 78, 76, 71], 0.105, 0.16);
    },
  ],
  surge: [
    0.93,
    ({ run, sweep }) => {
      sweep(0, 0.28, 98, 392, 0.22);
      run([57, 64, 69, 73, 76, 81], 0.061, 0.18);
    },
  ],
  ready: [0.56, ({ run }) => run([81, 86], 0.077, 0.102)],
  upgrade: [0.92, ({ run }) => run([74, 78, 81, 86], 0.095, 0.175)],
  win: [
    2.65,
    ({ run, note }) => {
      run([62, 66, 69, 74, 78, 81, 78, 81], 0.122, 0.2);
      for (const pitch of [50, 57, 62, 66, 69, 76])
        note("keys", 1.1, pitch, 0.104, 1.45);
      note("kick", 1.1, 36, 0.29);
      note("pan", 1.1, 86, 0.19);
      note("pan", 1.38, 86, 0.083);
      note("pan", 1.66, 86, 0.037);
    },
  ],
  loss: [
    1.95,
    ({ note, sweep }) => {
      [69, 66, 65, 61].forEach((p, i) => note("keys", i * 0.22, p, 0.24, 0.77));
      note("bass", 0.66, 30, 0.26, 1.15);
      sweep(0.72, 0.94, 185, 92, 0.1);
    },
  ],
  menu: [0.13, ({ sweep }) => sweep(0, 0.12, 445, 672, 0.1)],
  gate: [
    0.6,
    ({ run, sweep }) => {
      run([76, 83, 88], 0.045, 0.18);
      sweep(0, 0.34, 415, 830, 0.074);
    },
  ],
  launch: [
    0.84,
    ({ run, note, sweep }) => {
      note("kick", 0, 42, 0.38);
      sweep(0, 0.78, 98, 1174, 0.19);
      run([62, 66, 69, 76, 81, 86], 0.08, 0.145);
    },
  ],
  smash: [
    0.96,
    ({ sweep, note }) => {
      for (const t of [0, 0.28]) {
        note("kick", t, 32, 0.5);
        sweep(t, 0.63, 380, 50, 0.18);
        note("rim", t, 49, 0.13);
      }
    },
  ],
  shatter: [
    0.65,
    ({ run, note }) => {
      note("hat", 0, 62, 0.25);
      note("rim", 0.03, 57, 0.25);
      run([96, 90, 83, 78], 0.031, 0.16);
    },
  ],
  full: [
    1,
    ({ run, note }) => {
      run([69, 76, 81, 85], 0.07, 0.2);
      note("keys", 0.21, 88, 0.13, 0.7);
    },
  ],
  sunrise: [
    1.1,
    ({ run, sweep, note }) => {
      sweep(0, 1.1, 68, 880, 0.17);
      sweep(0.12, 0.98, 102, 1320, 0.13);
      run([54, 61, 66, 69, 73, 78, 81, 85], 0.106, 0.17);
      note("kick", 0, 41, 0.25);
    },
  ],
  sunfall: [
    1.8,
    ({ run, sweep, note }) => {
      note("kick", 0, 35, 0.58);
      note("kick", 0.095, 29, 0.4);
      sweep(0, 1.1, 160, 31, 0.22);
      sweep(0.07, 0.92, 220, 45, 0.17);
      note("hat", 0.03, 22, 0.28);
      run([86, 81, 76, 69], 0.07, 0.16);
      for (const p of [50, 57, 66, 76]) note("keys", 0.17, p, 0.12, 1.5);
    },
  ],
  guard: [
    0.3,
    ({ sweep, note }) => {
      sweep(0, 0.22, 320, 990, 0.12);
      note("hat", 0, 45, 0.17);
    },
  ],
  block: [
    0.38,
    ({ sweep, note }) => {
      sweep(0, 0.24, 700, 90, 0.16);
      note("rim", 0, 35, 0.24);
    },
  ],
  perfect: [
    1,
    ({ run, sweep, note }) => {
      note("kick", 0, 37, 0.43);
      sweep(0, 0.46, 149, 44, 0.17);
      sweep(0.05, 0.45, 444, 1332, 0.1);
      run([73, 80, 85], 0.056, 0.2);
    },
  ],
  overdrive: [
    0.96,
    ({ sweep, note, run }) => {
      note("kick", 0, 41, 0.38);
      sweep(0.01, 0.64, 82, 328, 0.16);
      run([57, 64, 69, 76, 81], 0.078, 0.17);
    },
  ],
  trophy: [
    1.1,
    ({ run, note }) => {
      run([76, 80, 83, 88], 0.086, 0.12);
      for (const pitch of [64, 71, 76]) note("keys", 0.26, pitch, 0.08, 0.8);
    },
  ],
  // Patterns emitted by The Undertow.
  breaker: [
    0.78,
    ({ sweep, note }) => {
      note("rim", 0, 44, 0.21);
      sweep(0, 0.56, 124, 392, 0.21);
      sweep(0.18, 0.48, 185, 587, 0.13);
    },
  ],
  jets: [
    0.6,
    ({ sweep }) => {
      for (let i = 0; i < 3; i++) sweep(0.14 * i, 0.145, 785, 395, 0.17);
    },
  ],
  geyser: [
    1.11,
    ({ sweep }) => {
      for (const t of [0, 0.3, 0.55, 0.75, 0.9])
        sweep(t, 0.13, 260, 680 + 300 * t, 0.17);
    },
  ],
  phase: [
    1,
    ({ note, sweep }) => {
      note("kick", 0, 31, 0.42);
      sweep(0, 0.8, 247, 62, 0.22);
      sweep(0.05, 0.73, 370, 93, 0.13);
    },
  ],
};

export function renderCue(a, name) {
  if (!Object.hasOwn(gestures, name)) return null;
  const [length, write] = gestures[name];
  const buffer = a.createBuffer(1, Math.ceil(rate * length), rate);
  const data = buffer.getChannelData(0);
  const kit = (bank ??= instruments());
  function note(sound, start, pitch, gain, duration = length) {
    place(
      data,
      kit[sound],
      start,
      gain,
      pitch,
      Math.min(duration, length - start),
    );
  }
  function run(notes, spacing, gain) {
    notes.forEach((pitch, i) => note("pan", i * spacing, pitch, gain, 0.48));
  }
  function sweep(start, duration, low, high, gain) {
    const offset = Math.round(start * rate);
    const n = Math.min(Math.floor(rate * duration), data.length - offset);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const phase = tau * t * (low + (0.5 * (high - low) * i) / n);
      const env = Math.min(1, t * 140) * (1 - i / n) ** 2;
      data[i + offset] += gain * env * (sin(phase) + 0.27 * sin(phase * 2.01));
    }
  }
  write({ note, run, sweep });
  return buffer;
}
