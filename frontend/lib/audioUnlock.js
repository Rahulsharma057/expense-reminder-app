"use client";

// Browsers block audio from starting without a prior user gesture
// somewhere on the page. The medicine alarm is triggered by a server
// push/socket event, not a click, so by the time it needs to ring the
// gesture may be long past — but the AudioContext it needs stays usable
// for the rest of the page's life once any single gesture has occurred.
// This creates (and resumes) one shared context on the very first
// tap/key anywhere in the app, so it's already unlocked by the time an
// alarm actually needs to play.

let ctx = null;
let listenersAttached = false;

function unlock() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
}

export function ensureAudioUnlockListener() {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;
  ["pointerdown", "touchstart", "keydown"].forEach((evt) =>
    window.addEventListener(evt, unlock, { passive: true })
  );
}

// Reuses the unlocked context if one exists yet (e.g. the alarm fires
// before any gesture happened at all) — resume() will then silently
// fail until a gesture occurs, same as it always would have.
export function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  return ctx;
}
