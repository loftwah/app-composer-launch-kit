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
    zoom: initial.fit === "cover" ? initial.zoom : Math.max(125, initial.zoom),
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
  const undo = dialog.querySelector<HTMLButtonElement>("#frame-undo")!;
  const redo = dialog.querySelector<HTMLButtonElement>("#frame-redo")!;
  const crop = () => ({
    x: draft.x,
    y: draft.y,
    zoom: draft.zoom,
    spacing: draft.spacing,
  });
  const steps = [crop()];
  let index = 0;
  function record() {
    const last = steps[index]!;
    if (
      last.x === draft.x &&
      last.y === draft.y &&
      last.zoom === draft.zoom &&
      last.spacing === draft.spacing
    )
      return;
    steps.splice(index + 1, steps.length, crop());
    if (steps.length > 31) steps.shift();
    index = steps.length - 1;
    undo.disabled = false;
    redo.disabled = true;
  }
  function restore(offset: number) {
    if (drag || !steps[index + offset]) return;
    index += offset;
    Object.assign(draft, steps[index]);
    zoom.value = String(draft.zoom);
    space.value = String(draft.spacing);
    draw();
  }
  undo.addEventListener("click", () => restore(-1), options);
  redo.addEventListener("click", () => restore(1), options);
  dialog.addEventListener(
    "keydown",
    (event) => {
      if (
        !(event.ctrlKey || event.metaKey) ||
        event.altKey ||
        event.key.toLowerCase() !== "z"
      )
        return;
      event.preventDefault();
      restore(event.shiftKey ? 1 : -1);
    },
    options,
  );
  function draw() {
    undo.disabled = index === 0;
    redo.disabled = index === steps.length - 1;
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
  zoom.addEventListener("change", record, options);
  space.addEventListener("change", record, options);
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
    "pointercancel",
    (event) => {
      if (drag?.pointer !== event.pointerId) return;
      draft.x = drag.x;
      draft.y = drag.y;
      drag = undefined;
      draw();
    },
    options,
  );
  art.addEventListener(
    "lostpointercapture",
    (event) => {
      if (drag?.pointer !== event.pointerId) return;
      drag = undefined;
      record();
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
      record();
      draw();
    },
    options,
  );
  dialog.querySelector("#frame-centre")!.addEventListener(
    "click",
    () => {
      draft.x = draft.y = 50;
      record();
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
