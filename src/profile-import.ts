// MIT. The exported ZIP carries the finished PNG and recipe, never original artwork.
import { unzip, MAX_PACKAGE } from "./archive.js";
import { inspectRaster, MAX_BYTES, sha256 } from "./contract.js";
import { validatePNG } from "./package.js";
import { recipe, validateRecipe, type ProfileRecipe } from "./profile.js";

export function cardReceipt(
  r: ProfileRecipe,
  asset: { name: string; sha256: string },
) {
  return {
    format: "linkarooie.share-card",
    version: 1,
    profile: r.profile,
    image: {
      path: `/brand/generated/${asset.name}`,
      sha256: asset.sha256,
      type: "image/png",
      width: 1200,
      height: 630,
      alt: r.text.alt,
    },
    text: {
      name: r.text.name,
      handle: r.text.handle,
      description: r.text.description,
    },
    preset: r.preset,
    renderer: r.renderer,
  };
}
export function profileSeed(raw: unknown) {
  const v = raw as Record<string, unknown>;
  const seed =
    v?.format === "linkarooie.profile-snapshot" && v.version === 1
      ? { ...recipe(), profile: v.profile, text: v.text }
      : raw;
  return validateRecipe(seed);
}
function parse(text: string) {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw Error("Choose a profile recipe or snapshot as JSON.");
  }
}

export async function openArchive(file: File) {
  if (file.size > MAX_PACKAGE)
    throw Error("Choose a profile card ZIP up to 8 MiB.");
  const files = unzip(new Uint8Array(await file.arrayBuffer()));
  function entry(name: string) {
    const bytes = files.get(name);
    if (!bytes || bytes.length > 32768)
      throw Error("Choose a profile card ZIP from Launch Kit.");
    return parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  }
  const saved = validateRecipe(entry("profile-card.json"));
  const receipt = entry("share-card.json");
  const name = [...files.keys()].find((key) =>
    /^profile-[a-f0-9]{64}\.png$/.test(key),
  );
  if (files.size !== 3 || !name)
    throw Error("Choose a ZIP with one saved profile card.");
  const bytes = files.get(name)!;
  const digest = await sha256(bytes);
  if (
    name !== "profile-" + digest + ".png" ||
    JSON.stringify(receipt) !==
      JSON.stringify(cardReceipt(saved, { name, sha256: digest }))
  )
    throw Error("The PNG or its details don’t match the saved card.");
  const header = inspectRaster(bytes);
  if (header.format !== "PNG" || header.width !== 1200 || header.height !== 630)
    throw Error("Expected a 1200 × 630 profile PNG.");
  await validatePNG(bytes);
  return { saved, image: { name, bytes: Uint8Array.from(bytes) } };
}

export async function openCard(files: File[]) {
  const docs = files.filter(
    (f) =>
      /\.(json|zip)$/i.test(f.name) ||
      ["application/json", "application/zip"].includes(f.type),
  );
  if (docs.length !== 1 || files.length > 3)
    throw Error(
      "Choose one profile ZIP or JSON file and up to two original images.",
    );
  const file = docs[0];
  const zip = /\.zip$/i.test(file.name) || file.type === "application/zip";
  if (!zip && file.size > 32768) throw Error("Choose a recipe up to 32 KiB.");
  const { saved, image } = zip
    ? await openArchive(file)
    : { saved: profileSeed(parse(await file.text())), image: undefined };
  const sources: { portrait?: File; banner?: File } = {};
  const roles = ["portrait", "banner"] as const;
  for (const candidate of files) {
    if (candidate === file) continue;
    if (!candidate.size || candidate.size > MAX_BYTES)
      throw Error("Choose images up to 10 MiB each.");
    const digest = await sha256(new Uint8Array(await candidate.arrayBuffer()));
    const matches = roles.filter(
      (role) => saved.assets[role]?.sha256 === digest && !sources[role],
    );
    if (!matches.length)
      throw Error(
        "One image doesn’t match this card. Choose the original files or open the card on its own.",
      );
    for (const role of matches) sources[role] = candidate;
  }
  const missing = roles.filter((role) => saved.assets[role] && !sources[role]);
  if (files.length > 1 && missing.length)
    throw Error(
      "Include the original " +
        missing.join(" and ") +
        " or open the card on its own.",
    );
  return { saved, image, sources, missing };
}
