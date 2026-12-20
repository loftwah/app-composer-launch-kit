export type Theme = "light" | "dark";

/** The local preference shared by the editor and Help. */
export const THEME_KEY = "launch-kit:theme";

/**
 * The saved editor preference, falling back to the dark design when storage is
 * denied or holds anything other than an explicit light choice.
 */
export function savedTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

/** Appearance changes only editor chrome. Rendering never reads these values. */
export function bindAppearance() {
  const $ = (id: string) => document.getElementById(id)!;
  function theme(value: string) {
    document.documentElement.dataset.theme = value;
    $("theme").setAttribute("aria-pressed", String(value === "dark"));
  }
  theme(savedTheme());

  const materialKey = "launch-kit:control-material";
  const materialButton = $("solid-controls");
  function setSolidControls(solid: boolean) {
    document.documentElement.dataset.material = solid ? "solid" : "system";
    materialButton.setAttribute("aria-pressed", String(solid));
  }
  try {
    setSolidControls(localStorage.getItem(materialKey) === "solid");
  } catch {
    setSolidControls(false);
  }
  materialButton.hidden = false;
  materialButton.addEventListener("click", () => {
    const solid = materialButton.getAttribute("aria-pressed") !== "true";
    setSolidControls(solid);
    try {
      localStorage.setItem(materialKey, solid ? "solid" : "system");
    } catch {
      // The control still works on this page when browser storage is unavailable.
    }
  });
  $("theme").addEventListener("click", () => {
    const next =
      document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    theme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  });

  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    theme(savedTheme());
    try {
      setSolidControls(localStorage.getItem(materialKey) === "solid");
    } catch {}
  });
}
