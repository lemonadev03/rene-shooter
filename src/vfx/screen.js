import { on } from "../core/events.js";
import { input, player, state } from "../core/state.js";
import {
  DASH_DURATION,
  SLIDE_DURATION,
  SPRINT_SPEED,
} from "../config/player.js";
import { NOVA_DURATION, STASIS_DURATION } from "../config/powers.js";
import { reducedMotion as reduce } from "../core/settings.js";

// A single transient layer behind the HUD. Re-triggering an effect rewinds it
// instead of creating another canvas, emitter or timer.
const duration = {
  dash: DASH_DURATION + 0.11,
  jump: 0.3,
  hurt: 0.47,
  kill: 0.36,
  combo: 0.96,
  nova: NOVA_DURATION,
  stasis: STASIS_DURATION,
  surge: 0.95,
  win: 3.6,
};
const names = Object.keys(duration);
const age = { ...duration };
const colors = ["#ffce36", "#ff667c", "#67f8ff", "#fff8c9", "#bf96ff"];
// Stable variation without consuming gameplay randomness.
const noise = Float32Array.from({ length: 256 }, (_, i) => {
  const n = Math.sin(i * 19.391 + 3.17) * 3491.67;
  return n - Math.floor(n);
});
let canvas,
  ctx,
  w,
  h,
  unit,
  active = false;
let lateral, reverse, combo, titleBounds;
const tau = Math.PI * 2;

function resize() {
  w = Math.max(1, innerWidth);
  h = Math.max(1, innerHeight);
  unit = Math.min(w, h);
  // At most one 1280×720 frame of RGBA, including on high-DPI displays.
  const scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(921600 / (w * h)));
  canvas.width = Math.max(1, Math.floor(w * scale));
  canvas.height = Math.max(1, Math.floor(h * scale));
  ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  titleBounds = null;
}

export function initScreenFX() {
  if (canvas) return;
  canvas = document.createElement("canvas");
  canvas.id = "screenFX";
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText =
    "display:none;position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4";
  ctx = canvas.getContext("2d");
  document.body.append(canvas);
  addEventListener("resize", resize);
  on("hurt", () => screenFX("hurt"));
  on("jump", ({ double }) => {
    if (double) screenFX("jump");
  });
  on("kill", () => {
    screenFX("kill");
    if (state.combo >= 2) {
      combo = Math.min(state.combo, 6);
      screenFX("combo");
    }
  });
}

export function resetScreenFX() {
  if (!active) return;
  Object.assign(age, duration);
  ctx.clearRect(0, 0, w, h);
  canvas.style.display = "none";
  canvas.style.zIndex = "4";
  active = false;
}

function showLayer() {
  if (!active) {
    if (!w) resize();
    canvas.style.display = "block";
    active = true;
  }
}

export function screenFX(name) {
  if (name === "win") resetScreenFX();
  showLayer();
  if (name === "win") {
    canvas.style.zIndex = "12";
    titleBounds = null;
  }
  if (name === "dash") {
    const k = input.keys;
    lateral =
      input.joyVec.x +
      Number(!!(k.KeyD || k.ArrowRight)) -
      Number(!!(k.KeyA || k.ArrowLeft));
    reverse = input.joyVec.y > 0.4 || k.KeyS || k.ArrowDown;
  }
  age[name] = 0;
}

function diamond(x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.55, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.55, y);
  ctx.fill();
}

// Crescent-shaped tongues follow the solar front. Two sweeps of the same
// ellipse meet at the tail so its hard, white-hot leading edge tapers out.
function corona(rx, ry, p) {
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8 + 1.4 * p;
    const b = a + 0.68;
    const r = 1 + 0.08 * (i % 2);
    const thickness = (1 - p) * (i % 2 ? 0.07 : 0.115);
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, rx * r, ry * r, 0, a, b);
    ctx.lineTo(
      w / 2 + rx * (r + thickness) * Math.cos(b - 0.13),
      h / 2 + ry * (r + thickness) * Math.sin(b - 0.13),
    );
    ctx.quadraticCurveTo(
      w / 2 + rx * (r + thickness) * Math.cos(a + 0.29),
      h / 2 + ry * (r + thickness) * Math.sin(a + 0.29),
      w / 2 + rx * r * Math.cos(a),
      h / 2 + ry * r * Math.sin(a),
    );
    ctx.fillStyle = i % 2 ? "#ff6b17ba" : "#ffce18d9";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(w / 2, h / 2, rx * r, ry * r, 0, a + 0.12, b);
    ctx.lineWidth = unit * 0.005;
    ctx.strokeStyle = "#ffffcc";
    ctx.stroke();
  }
}

function burst(name, p) {
  const nova = name === "nova";
  const count = nova ? 42 : 12;
  const distance = 1 - (1 - p) ** 3;
  const rx = nova ? w * (0.13 + distance * 0.53) : 26 + distance * 40;
  const ry = nova ? h * (0.13 + distance * 0.53) : rx;
  if (nova) corona(rx, ry, p);
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, rx, ry, 0, 0, tau);
  ctx.strokeStyle = nova ? "#ffbb17a0" : "#ff8539";
  ctx.lineWidth = nova ? unit * 0.036 * (1 - p) : 2;
  ctx.stroke();
  ctx.strokeStyle = "#fff6bc";
  ctx.lineWidth = nova ? 3 : 1;
  ctx.stroke();
  for (let i = 0; i < count; i++) {
    const a = (tau * (i + 0.4 * noise[i])) / count;
    const d = 0.82 + noise[i + 40] * 0.52;
    const x = w / 2 + rx * d * Math.cos(a),
      y = h / 2 + ry * d * Math.sin(a);
    diamond(x, y, (nova ? 16 : 8) * (1 - p), i % 2 ? "#ffb314" : "#fffadb");
  }
}

// Boosts and slides shear two ribbons past each side of the camera. Confine
// the whole wake to the outer fifth of the display, even in portrait.
function wake(speed) {
  const reach = Math.min(w * 0.2, unit * 0.3);
  ctx.save();
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 5; i++) {
      const seed = noise[i + 10 * side];
      const t = (state.time * 1.9 + seed + i * 0.2) % 1;
      const x = reach * (1 - t);
      const rise = i % 2 ? -0.27 : 0.29;
      const y = h * (0.52 + rise * (0.44 + t) + (seed - 0.5) * 0.15);
      const width = unit * (i % 2 ? 0.006 : 0.011) * speed;
      const tail = reach * Math.min(t, 0.55);
      const dy = h * rise * Math.min(t, 0.33);
      ctx.globalAlpha = speed * Math.sin(t * Math.PI);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + tail * 0.32, y - dy * 0.8, x + tail, y - dy);
      ctx.quadraticCurveTo(x + tail * 0.32, y - dy * 0.8 + width, x, y + width);
      ctx.fillStyle = i % 2 ? "#e0ffff" : "#41f4ff";
      ctx.fill();
      diamond(x, y, width * 1.4, "#ffffff");
    }
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.restore();
}

// Each side has its own coordinate system, with +Y pointing into the frame.
function edge(name, p, length, side) {
  const seed = side * 48;
  if (name === "surge") {
    const step = Math.floor(p * 7);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 1; i <= 24; i++) {
      const x = (i * length) / 24;
      const y = unit * 0.1 * noise[(seed + i + step * 11) & 255];
      ctx.lineTo(x, y);
      if (i % 4 === 2) {
        const branch = unit * (0.45 + noise[seed + i + 23] * 0.65);
        const dx = (i % 8 === 2 ? 1 : -1) * branch;
        ctx.lineTo(x + dx * 0.026, y + branch * 0.044);
        ctx.lineTo(x + dx * 0.013, y + branch * 0.039);
        ctx.lineTo(x + dx * 0.052, y + branch * 0.092);
        ctx.moveTo(x, y);
      }
    }
    ctx.lineTo(length, 0);
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#942fff65";
    ctx.lineWidth = 10;
    ctx.stroke();
    ctx.strokeStyle = "#c590ff";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = "#fff8ff";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    return;
  }
  if (name === "hurt") {
    ctx.fillStyle = "#ff344e";
    for (const t of [0.32, 0.5, 0.68]) {
      const x = length * t;
      const r = unit * (t === 0.5 ? 0.052 : 0.029);
      const y = r * (1 + p);
      ctx.beginPath();
      ctx.moveTo(x - r, y - r * 0.65);
      ctx.lineTo(x, y);
      ctx.lineTo(x + r, y - r * 0.65);
      ctx.lineTo(x, y + r * 0.43);
      ctx.fill();
    }
    return;
  }
  const ice = name === "stasis";
  const jump = name === "jump";
  const n = ice ? 22 : 14;
  for (let i = 0; i < n; i++) {
    const u = noise[seed + i],
      v = noise[seed + i + 22];
    const x = (length * (i + u)) / n;
    if (ice) {
      const r = (0.025 + 0.12 * v * v) * unit * Math.min(1, p * 9, 5 * (1 - p));
      const tip = x + (u - 0.5) * r;
      ctx.fillStyle = "#58c8ffb8";
      ctx.beginPath();
      ctx.moveTo(x - r * 0.37, 0);
      ctx.lineTo(tip, r);
      ctx.lineTo(x + r * 0.34, 0);
      ctx.fill();
      ctx.fillStyle = "#cbfbffda";
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(tip, r);
      ctx.lineTo(x + r * 0.23, 0);
      ctx.fill();
      if (v > 0.6)
        diamond(tip, r + unit * (0.012 + 0.046 * p), unit * 0.008, "#edffff");
    } else {
      const progress = jump || reverse ? p : 1 - p;
      const y = (0.1 + v * 0.2) * unit * (0.3 + 0.7 * progress);
      // Lateral dashes shift the vanishing point toward travel. On an air
      // jump only vertical streaks fall past the sides of the camera.
      const down = side === 1 ? 1 : -1;
      const offset = jump
        ? -down * unit * 0.16
        : (length * 0.5 - x) * 0.26 +
          (side % 2 ? 0 : lateral * w * (side === 0 ? 0.18 : -0.18));
      const start = jump ? x + down * unit * p * 0.18 : x;
      const base = jump ? y : 0;
      ctx.fillStyle = i % 3 ? "#a6f7ffb5" : "#ffffff";
      ctx.beginPath();
      ctx.moveTo(start, base);
      if (jump) ctx.lineTo(start, base + 2.5);
      else ctx.lineTo(start + 3 + u * 7, base);
      ctx.lineTo(start + offset, y);
      ctx.fill();
    }
  }
}

function celebrate(p, win) {
  const count = win ? 128 : combo * 6;
  const size = Math.max(5, Math.min(unit * 0.018, 15)) * (win ? 1 : 0.82);
  for (let i = 0; i < count; i++) {
    const u = noise[i],
      v = noise[i + 120];
    const t = win ? p * 1.9 - u * 0.95 : p * 1.2 - u * 0.2;
    if (t < 0 || t > 1) continue;
    const inset = (0.025 + v * 0.17) * Math.sin(t * Math.PI);
    const x = w * (i % 2 ? inset : 1 - inset);
    const y = win
      ? h * (1 - 4 * t * (1 - t) * (0.55 + u * 0.56))
      : h * (0.48 - 0.76 * t * (1 - t) + t * 0.32 + u * 0.15);
    if (i % 5 === 0) {
      const r = size * (0.7 + Math.sin(Math.PI * t));
      diamond(x, y, r, "#fff6b1");
      ctx.fillRect(x - r, -1 + y, 2 * r, 2);
      continue;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 9 + u * 5);
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(
      -size * 0.4,
      -size,
      size * 0.8,
      size * (0.3 + 1.7 * Math.abs(Math.cos(14 * t + v))),
    );
    ctx.restore();
  }
  if (win) {
    titleBounds ??= document.getElementById("endTitle").getBoundingClientRect();
    ctx.clearRect(
      titleBounds.x - 8,
      titleBounds.y - 8,
      titleBounds.width + 16,
      titleBounds.height + 16,
    );
  }
}

export function updateScreenFX(dt) {
  const speed =
    state.mode === "play" && !reduce.matches && !player.aiming
      ? Math.max(
          Math.min(1, (player.speedNow - SPRINT_SPEED) / 9),
          Math.sin((player.sliding * Math.PI) / SLIDE_DURATION) * 0.8,
        )
      : 0;
  if (speed > 0.05) showLayer();
  if (!active) return;
  ctx.clearRect(0, 0, w, h);
  let visible = speed > 0.05;
  if (visible) wake(speed);
  for (const name of names) {
    if (age[name] >= duration[name]) continue;
    visible = true;
    const p = age[name] / duration[name];
    age[name] += dt;
    ctx.globalAlpha = Math.min(1, (1 - p) * (name === "stasis" ? 5 : 2.1));
    if (reduce.matches) {
      // Give the same colour cue without optic flow or flashing forks.
      ctx.globalAlpha *= 0.48;
      ctx.strokeStyle =
        name === "hurt"
          ? "#ff4761"
          : name === "surge"
            ? "#cd85ff"
            : ["dash", "jump", "stasis"].includes(name)
              ? "#8ae8ff"
              : "#ffcd44";
      ctx.lineWidth = unit * 0.024;
      ctx.strokeRect(0, 0, w, h);
    } else if (name === "kill" || name === "nova") burst(name, p);
    else if (name === "combo" || name === "win") celebrate(p, name === "win");
    else {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const length = i % 2 ? h : w;
        if (name !== "jump" || i % 2) edge(name, p, length, i);
        ctx.translate(length, 0);
        ctx.rotate(Math.PI / 2);
      }
      ctx.restore();
    }
  }
  if (!visible) resetScreenFX();
}
