import type { Settings } from "./contract.js";
import { paintIcon, type Source } from "./processing.js";

// Cover scales the shorter side to the inner square. Focus is the fraction
// of the excess image that lies to the left or above that square.
export function pan(
  start: number,
  delta: number,
  side: number,
  ratio: number,
  zoom: number,
) {
  const excess = side * ((ratio * zoom) / 100 - 1);
  return excess < 0.01
    ? start
    : Math.min(100, Math.max(0, Math.round(start - (delta * 100) / excess)));
}
export function frameIcon(
  source: Source,
  initial: Settings,
  apply: (next: Settings) => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>("#frame")!;
  const art = dialog.querySelector<HTMLCanvasElement>("#frame-art")!;
  const proofs = dialog.querySelectorAll<HTMLCanvasElement>(
    ".frame-proof canvas",
  );
  const zoom = dialog.querySelector<HTMLInputElement>("#frame-zoom")!;
  const space = dialog.querySelector<HTMLInputElement>("#frame-space")!;
  const draft: Settings = {
    ...initial,
    fit: "cover",
    zoom: Math.max(125, initial.zoom),
  };
  zoom.value = String(draft.zoom);
  space.value = String(draft.spacing);
  const life = new AbortController();
  const options = { signal: life.signal };
  function close() {
    life.abort();
    dialog.close();
    for (const canvas of [art, ...proofs])
      canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
  }
  function draw() {
    paintIcon(art, source, draft, false);
    proofs.forEach((canvas, i) => paintIcon(canvas, source, draft, i === 3));
    dialog.querySelector("output#frame-percent")!.textContent =
      draft.zoom + "%";
    dialog.querySelector("output#frame-margin")!.textContent =
      draft.spacing + "%";
  }
  function update() {
    draft.zoom = Number(zoom.value);
    draft.spacing = Number(space.value);
    draw();
  }
  zoom.addEventListener("input", update, options);
  space.addEventListener("input", update, options);
  let drag:
    | { pointer: number; startX: number; startY: number; x: number; y: number }
    | undefined;
  art.addEventListener(
    "pointerdown",
    (event) => {
      if (drag || event.button !== 0) return;
      art.setPointerCapture(event.pointerId);
      drag = {
        pointer: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x: draft.x,
        y: draft.y,
      };
    },
    options,
  );
  art.addEventListener(
    "lostpointercapture",
    () => {
      drag = undefined;
    },
    options,
  );
  art.addEventListener(
    "pointermove",
    (event) => {
      if (!drag || drag.pointer !== event.pointerId) return;
      const side = art.getBoundingClientRect().width * (1 - draft.spacing / 50);
      const shortest = Math.min(source.width, source.height);
      draft.x = pan(
        drag.x,
        event.clientX - drag.startX,
        side,
        source.width / shortest,
        draft.zoom,
      );
      draft.y = pan(
        drag.y,
        event.clientY - drag.startY,
        side,
        source.height / shortest,
        draft.zoom,
      );
      draw();
    },
    options,
  );
  art.addEventListener(
    "keydown",
    (event) => {
      const step = event.shiftKey ? 10 : 1;
      const { key } = event;
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(key))
        return;
      event.preventDefault();
      const change = key === "ArrowLeft" || key === "ArrowUp" ? step : -step;
      const axis = key === "ArrowLeft" || key === "ArrowRight" ? "x" : "y";
      draft[axis] = Math.max(0, Math.min(100, draft[axis] + change));
      draw();
    },
    options,
  );
  dialog.querySelector("#frame-centre")!.addEventListener(
    "click",
    () => {
      draft.x = draft.y = 50;
      draw();
    },
    options,
  );
  dialog.querySelector("#frame-apply")!.addEventListener(
    "click",
    () => {
      close();
      apply(draft);
    },
    options,
  );
  dialog
    .querySelector("#frame-cancel")!
    .addEventListener("click", close, options);
  dialog.addEventListener("cancel", close, options);
  dialog.showModal();
  draw();
  return () => {
    if (!life.signal.aborted) close();
  };
}
