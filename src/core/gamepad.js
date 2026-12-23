import { $ } from "./utils.js";
import { state, input, camera, enemies } from "./state.js";
import { LOOK_SENSITIVITY } from "./input.js";
import { reducedMotion } from "./settings.js";
import { on } from "./events.js";

// Controllers. Sticks feed the same input fields as touch, and each button
// sends the key it stands for, so every rule about keys holds here too.

/** Fastest turn, at full stick (rad/s). */
const TURN = 3.4;
const TILT = 2.2;
const DEAD = 0.16;
/** Turning slows this much while a creature is near the crosshair. */
const FRICTION = 0.55;
const FRICTION_COS = Math.cos((6 * Math.PI) / 180);
const MENU_REPEAT = 0.22;

// Button numbers follow the W3C "standard" layout.
const A = 0,
  B = 1,
  Y = 3,
  LT = 6,
  RT = 7,
  START = 9;
const KEYS = {
  0: "Space",
  1: "KeyE",
  2: "KeyT",
  4: "KeyG",
  5: "KeyQ",
  11: "KeyC",
  12: "KeyV",
  13: "KeyR",
  14: "KeyF",
  15: "KeyX",
};
/** What the display shows for each key while a controller is in use. */
const LABELS = {
  E: "B",
  T: "X",
  G: "LB",
  Q: "RB",
  V: "↑",
  F: "←",
  X: "→",
};

const held = new Set();
let moving = false,
  aiming = false,
  firing = false,
  menuWait = 0,
  shown = false;

const send = (type, code) =>
  window.dispatchEvent(new KeyboardEvent(type, { code, cancelable: true }));

/** Stick travel with a round dead zone and a gentle start. */
function stick(x = 0, y = 0, power = 1) {
  const length = Math.hypot(x, y);
  if (length < DEAD) return [0, 0];
  const travel = Math.min(1, (length - DEAD) / (1 - DEAD)) ** power / length;
  return [x * travel, y * travel];
}

function showLabels(pad) {
  if (shown === pad) return;
  shown = pad;
  document.body.classList.toggle("pad", pad);
  for (const el of document.querySelectorAll("#hud kbd, .dash em")) {
    el.dataset.key ??= el.textContent;
    el.textContent = (pad && LABELS[el.dataset.key]) || el.dataset.key;
  }
}

const forward = { x: 0, y: 0, z: 0 };
function nearCreature() {
  const e = camera.matrixWorld.elements;
  forward.x = -e[8];
  forward.y = -e[9];
  forward.z = -e[10];
  return enemies.some((enemy) => {
    if (enemy.dead) return false;
    const x = enemy.pos.x - camera.position.x,
      y = enemy.pos.y + 0.7 * enemy.s - camera.position.y,
      z = enemy.pos.z - camera.position.z,
      length = Math.hypot(x, y, z);
    return (
      length > 0.01 &&
      (x * forward.x + y * forward.y + z * forward.z) / length > FRICTION_COS
    );
  });
}

/* Menus */

const visible = (el) =>
  el.offsetWidth > 0 && !el.disabled && !el.closest(".hidden");
function menuRoot() {
  const dialog = document.querySelector("dialog[open]");
  if (dialog) return dialog;
  if (state.mode === "scene") return visible($("choice")) ? $("choice") : null;
  if (state.mode === "title") return $("title");
  return [...document.querySelectorAll(".screen")].find(visible) || null;
}
function moveFocus(root, dx, dy) {
  const items = [...root.querySelectorAll("button, input")].filter(visible);
  if (!items.length) return;
  const from = document.activeElement;
  if (!items.includes(from)) {
    (items.find((el) => el.classList.contains("primary")) || items[0]).focus();
    return;
  }
  if (from.type === "range" && dx) {
    if (dx > 0) from.stepUp();
    else from.stepDown();
    from.dispatchEvent(new Event("input", { bubbles: true }));
    return;
  }
  const a = from.getBoundingClientRect();
  const center = (r) => [r.left + r.width / 2, r.top + r.height / 2];
  const [ax, ay] = center(a);
  let best = null,
    nearest = Infinity;
  for (const el of items) {
    if (el === from) continue;
    const [x, y] = center(el.getBoundingClientRect());
    const ahead = (x - ax) * dx + (y - ay) * dy;
    const across = Math.abs((x - ax) * dy) + Math.abs((y - ay) * dx);
    if (ahead < 4) continue;
    const distance = ahead + across * 2.2;
    if (distance < nearest) {
      nearest = distance;
      best = el;
    }
  }
  best?.focus();
}
function menu(root, pressed, pad, dt) {
  const [x, y] = stick(pad.axes[0], pad.axes[1]);
  const down = (n) => pad.buttons[n]?.pressed;
  const dx = down(15) || x > 0.5 ? 1 : down(14) || x < -0.5 ? -1 : 0;
  const dy = down(13) || y > 0.5 ? 1 : down(12) || y < -0.5 ? -1 : 0;
  menuWait = dx || dy ? menuWait - dt : 0;
  if ((dx || dy) && menuWait <= 0) {
    moveFocus(root, dy ? 0 : dx, dy);
    menuWait = MENU_REPEAT;
  }
  if (pressed(A)) {
    const at = document.activeElement;
    if (root.contains(at) && at !== root) at.click();
    else root.querySelector("button.primary:not(.hidden)")?.click();
  }
  if (pressed(B)) {
    if (root.tagName === "DIALOG") root.close();
    else if (state.mode === "pause") $("resume").click();
  }
}

/** Let go of everything a controller was holding. */
function release() {
  if (moving) input.joyVec.x = input.joyVec.y = 0;
  if (aiming) input.touchAim = false;
  if (firing) input.touchFire = false;
  moving = aiming = firing = false;
}

/** Read the controller once a frame. @param {number} dt */
export function updateGamepad(dt) {
  const pads = navigator.getGamepads?.() || [];
  let pad = null;
  for (const p of pads) if (p?.connected && p.mapping === "standard") pad ??= p;
  if (!pad) {
    if (held.size || moving || aiming || firing) {
      release();
      for (const n of held) if (KEYS[n]) send("keyup", KEYS[n]);
      held.clear();
    }
    return;
  }
  const fresh = [];
  pad.buttons.forEach((button, n) => {
    const down = button.pressed || button.value > 0.35;
    if (down && !held.has(n)) {
      held.add(n);
      fresh.push(n);
    } else if (!down && held.delete(n) && KEYS[n]) send("keyup", KEYS[n]);
  });
  const pressed = (n) => fresh.includes(n);
  const [mx, my] = stick(pad.axes[0], pad.axes[1]);
  const [lx, ly] = stick(pad.axes[2], pad.axes[3], 1.9);
  if (fresh.length || mx || my || lx || ly) showLabels(true);

  if (pressed(START)) {
    send("keydown", "KeyP");
    return;
  }
  const root = menuRoot();
  if (root) {
    release();
    menu(root, pressed, pad, dt);
    return;
  }
  if (state.mode === "scene") {
    if (pressed(A)) send("keydown", "Space");
    if (pressed(Y)) $("skip").click();
    return;
  }
  if (state.mode !== "play") return release();

  for (const n of fresh) if (KEYS[n]) send("keydown", KEYS[n]);
  if (pressed(Y)) send("keydown", state.weapon === 1 ? "Digit2" : "Digit1");
  if (mx || my || moving) {
    input.joyVec.x = mx;
    input.joyVec.y = my;
    moving = !!(mx || my);
  }
  const wantsAim = held.has(LT);
  if (wantsAim || aiming) input.touchAim = aiming = wantsAim;
  const wantsFire = held.has(RT);
  if (wantsFire || firing) input.touchFire = firing = wantsFire;
  if (lx || ly) {
    const speed =
      (state.game !== "rush" && nearCreature() ? FRICTION : 1) *
      (input.touchAim ? 0.6 : 1);
    input.lookX += (lx * TURN * speed * dt) / LOOK_SENSITIVITY;
    input.lookY += (ly * TILT * speed * dt) / LOOK_SENSITIVITY;
  }
}

function rumble(strong, weak, ms) {
  if (!shown || reducedMotion.matches) return;
  for (const pad of navigator.getGamepads?.() || [])
    pad?.vibrationActuator
      ?.playEffect?.("dual-rumble", {
        duration: ms,
        strongMagnitude: strong,
        weakMagnitude: weak,
      })
      ?.catch?.(() => {});
}
export function initGamepad() {
  on("hurt", () => rumble(0.7, 0.4, 180));
  on("kill", () => rumble(0, 0.45, 90));
  // Back to keys as soon as the player is.
  for (const type of ["keydown", "pointerdown"])
    addEventListener(
      type,
      (event) => event.isTrusted && showLabels(false),
      true,
    );
}
