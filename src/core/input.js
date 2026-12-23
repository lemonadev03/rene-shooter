import { $, clamp } from "./utils.js";
import { state as S, input, look } from "./state.js";
import { settings } from "./settings.js";

const canvas = $("c");
export const LOOK_SENSITIVITY = 0.0022;
const PITCH_LIMIT = (89 * Math.PI) / 180;

export async function requestPointerLock() {
  if (
    matchMedia("(pointer: coarse)").matches ||
    window.origin === "null" ||
    !canvas.requestPointerLock ||
    input.locked
  )
    return;
  try {
    await canvas.requestPointerLock({ unadjustedMovement: true });
  } catch {
    try {
      await canvas.requestPointerLock();
    } catch {
      /* Drag remains available. */
    }
  }
}

export function applyLookInput(dt) {
  // Continuous turning also works in embeds without pointer lock.
  const turn = (input.keys.KeyJ ? 1 : 0) - (input.keys.KeyL ? 1 : 0);
  look.yaw += turn * 2.8 * dt;
  const speed = LOOK_SENSITIVITY * settings.look;
  look.yaw -= input.lookX * speed;
  look.pitch = clamp(
    look.pitch - input.lookY * speed * (settings.invert ? -1 : 1),
    -PITCH_LIMIT,
    PITCH_LIMIT,
  );
  input.lookX = 0;
  input.lookY = 0;
}

// Touch tracking lives at module level so resetInput can release it too.
let joyId = null;
let lookId = null;
let lookLast = { x: 0, y: 0 };

export function resetInput() {
  for (const key in input.keys) delete input.keys[key];
  Object.assign(input, {
    mouseDown: false,
    rmb: false,
    dragging: false,
    lookX: 0,
    lookY: 0,
    touchFire: false,
    touchAim: false,
  });
  input.joyVec.x = 0;
  input.joyVec.y = 0;
  joyId = null;
  lookId = null;
  lookLast = { x: 0, y: 0 };
  $("joyStick").style.transform = "translate(-50%,-50%)";
}

export function initInput({ tryJump, tryDash, setWeapon, interact }) {
  addEventListener("keydown", (e) => {
    if (S.mode !== "play" || e.repeat) return;
    input.keys[e.code] = true;
    if (e.code === "KeyE") tryDash();
    if (e.code === "KeyT") interact();
    if (e.code === "Space") {
      e.preventDefault();
      tryJump();
    }
    if (S.game !== "rush" && e.code === "Digit1") setWeapon(1);
    if (S.game !== "rush" && e.code === "Digit2") setWeapon(2);
    if (
      [
        "KeyW",
        "KeyA",
        "KeyS",
        "KeyD",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
      ].includes(e.code)
    )
      e.preventDefault();
  });
  addEventListener("keyup", (e) => (input.keys[e.code] = false));
  canvas.addEventListener("mousedown", (e) => {
    if (e.button === 0) input.mouseDown = true;
    if (e.button === 2) input.rmb = true;
    if (S.mode === "play") requestPointerLock();
  });
  addEventListener("mouseup", (e) => {
    if (e.button === 0) input.mouseDown = false;
    if (e.button === 2) input.rmb = false;
  });
  addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("pointerlockchange", () => {
    input.locked = document.pointerLockElement === canvas;
    input.dragging = false;
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "mouse") return;
    input.dragging = true;
    input.lastMX = e.clientX;
    input.lastMY = e.clientY;
  });
  addEventListener("pointerup", () => (input.dragging = false));
  addEventListener("mousemove", (e) => {
    if (S.mode !== "play") return;
    if (input.locked) {
      input.lookX += e.movementX;
      input.lookY += e.movementY;
    } else if (input.dragging) {
      input.lookX += e.clientX - input.lastMX;
      input.lookY += e.clientY - input.lastMY;
      input.lastMX = e.clientX;
      input.lastMY = e.clientY;
    }
  });
  addEventListener("blur", resetInput);

  const joy = $("joy");
  const joyStick = $("joyStick");
  for (const surface of [canvas, $("btnFire")]) {
    surface.addEventListener(
      "touchstart",
      (e) => {
        for (const t of e.changedTouches) {
          if (t.clientX > innerWidth * 0.45 && lookId === null) {
            lookId = t.identifier;
            lookLast = { x: t.clientX, y: t.clientY };
          }
        }
      },
      { passive: false },
    );
    surface.addEventListener(
      "touchmove",
      (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier !== lookId) continue;
          // Preserve the touch look speed, using the same unsmoothed frame path.
          input.lookX += ((t.clientX - lookLast.x) * 0.008) / LOOK_SENSITIVITY;
          input.lookY += ((t.clientY - lookLast.y) * 0.008) / LOOK_SENSITIVITY;
          lookLast = { x: t.clientX, y: t.clientY };
        }
      },
      { passive: false },
    );
    const releaseLook = (e) => {
      for (const t of e.changedTouches)
        if (t.identifier === lookId) lookId = null;
    };
    surface.addEventListener("touchend", releaseLook);
    surface.addEventListener("touchcancel", releaseLook);
  }
  joy.addEventListener(
    "touchstart",
    (e) => (joyId = e.changedTouches[0].identifier),
    { passive: true },
  );
  joy.addEventListener(
    "touchmove",
    (e) => {
      const t = [...e.changedTouches].find((t) => t.identifier === joyId);
      if (!t) return;
      const r = joy.getBoundingClientRect();
      let dx = (t.clientX - r.left - r.width / 2) / 38;
      let dy = (t.clientY - r.top - r.height / 2) / 38;
      const length = Math.hypot(dx, dy);
      if (length > 1) {
        dx /= length;
        dy /= length;
      }
      input.joyVec.x = dx;
      input.joyVec.y = dy;
      joyStick.style.transform = `translate(calc(-50% + ${dx * 30}px),calc(-50% + ${dy * 30}px))`;
    },
    { passive: true },
  );
  const releaseJoy = () => {
    joyId = null;
    input.joyVec.x = 0;
    input.joyVec.y = 0;
    joyStick.style.transform = "translate(-50%,-50%)";
  };
  joy.addEventListener("touchend", releaseJoy);
  joy.addEventListener("touchcancel", releaseJoy);
  $("btnDash").addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      tryDash();
    },
    { passive: false },
  );
  $("btnJump").addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      tryJump();
    },
    { passive: false },
  );
  $("btnFire").addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      input.touchFire = true;
    },
    { passive: false },
  );
  $("btnFire").addEventListener("touchend", () => (input.touchFire = false));
  $("btnFire").addEventListener("touchcancel", () => (input.touchFire = false));
  $("btnAim").addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      input.touchAim = !input.touchAim;
    },
    { passive: false },
  );
}
