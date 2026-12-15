// Compare the decoded PNG against the two actual tab colours. Measure
// composite channel differences, so a nearly invisible edge doesn't hide a
// white-on-white problem. This is a hint, not a legibility certification.
export function faviconHint(pixels: Uint8ClampedArray) {
  let visible = false,
    light = false,
    dark = false;
  const backdrop = [16, 17, 20];
  for (let p = 0; p < pixels.length; p += 4) {
    const alpha = pixels[p + 3] / 255;
    if (!alpha) continue;
    visible = true;
    for (let c = 0; c < 3; c++) {
      light ||= Math.abs(pixels[p + c] - 242) * alpha > 24;
      dark ||= Math.abs(pixels[p + c] - backdrop[c]) * alpha > 24;
    }
  }
  if (!visible)
    return "The 16px icon is fully transparent. Try another crop or choose an image with visible artwork.";
  if (!light && !dark)
    return "The 16px icon nearly disappears on both tabs. Try a more opaque image.";
  if (!light || !dark)
    return (
      "The 16px icon nearly disappears on the " +
      (!light ? "light" : "dark") +
      " tab. Try a contrasting Paper colour with transparency off."
    );
  return "";
}
