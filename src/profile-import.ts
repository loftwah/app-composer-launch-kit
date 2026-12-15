// MIT. Ordinary card ZIPs stay separate from opt-in private project archives.
import { zip, unzip, MAX_PACKAGE, MAX_PROJECT } from "./archive.js";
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

const roles = ["portrait", "banner"] as const;
type Role = (typeof roles)[number];
const cardName = "profile-card.zip";
const limits = "Choose a private project up to 29 MiB.";
const mismatch =
  "The original artwork doesn’t match this project. Open the enclosed profile-card.zip to recover the finished PNG.";

async function verifyOriginal(bytes: Uint8Array, digest: string, role: Role) {
  if (
    !bytes.length ||
    bytes.length > MAX_BYTES ||
    (await sha256(bytes)) !== digest
  )
    throw Error(mismatch);
  const { format } = inspectRaster(bytes);
  const extension = format.toLowerCase();
  return { name: role + "." + extension, type: "image/" + extension };
}

export async function privateProject(
  card: Uint8Array,
  saved: ProfileRecipe,
  sources: Partial<Record<Role, Blob>>,
) {
  const entries = new Map([[cardName, card]]);
  for (const role of roles) {
    const ref = saved.assets[role];
    if (!ref) continue;
    const source = sources[role];
    if (!source || source.size > MAX_BYTES)
      throw Error(
        "Add the matching " + role + " before saving a private project.",
      );
    const bytes = new Uint8Array(await source.arrayBuffer());
    const { name } = await verifyOriginal(bytes, ref.sha256, role);
    entries.set(name, bytes);
  }
  if (entries.size === 1)
    throw Error("This design needs no artwork. Save a card ZIP instead.");
  return zip(entries, "private-profile");
}

// Our STORE writer always puts the ordinary card first. This hint selects
// the outer limit only. Both levels still pass the full archive checks.
async function isProject(file: File) {
  return (await file.slice(30, 30 + cardName.length).text()) === cardName;
}

async function openProject(file: File) {
  if (file.size > MAX_PROJECT) throw Error(limits);
  const entries = unzip(
    new Uint8Array(await file.arrayBuffer()),
    "private-profile",
  );
  const card = entries.get(cardName);
  if (!card || card.length > MAX_PACKAGE)
    throw Error("Choose a project containing one saved card.");
  const { saved, image } = await openArchive(
    new File([Uint8Array.from(card)], cardName),
  );
  const sources: Partial<Record<Role, File>> = {};
  entries.delete(cardName);
  if (!entries.size) throw Error(mismatch);
  for (const role of roles) {
    const ref = saved.assets[role];
    if (!ref) continue;
    const key = [...entries.keys()].find((k) => k.startsWith(role + "."));
    const bytes = key && entries.get(key);
    if (!bytes) throw Error(mismatch);
    const { name, type } = await verifyOriginal(bytes, ref.sha256, role);
    if (key !== name) throw Error(mismatch);
    sources[role] = new File([Uint8Array.from(bytes)], name, { type });
    entries.delete(key);
  }
  if (entries.size) throw Error("Unexpected files in this private project.");
  return { saved, image, sources, missing: [] as Role[], project: true };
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
  if (zip && (await isProject(file))) {
    if (files.length !== 1)
      throw Error("Choose the private project ZIP on its own.");
    return openProject(file);
  }
  if (!zip && file.size > 32768) throw Error("Choose a recipe up to 32 KiB.");
  const { saved, image } = zip
    ? await openArchive(file)
    : { saved: profileSeed(parse(await file.text())), image: undefined };
  const sources: { portrait?: File; banner?: File } = {};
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
  return { saved, image, sources, missing, project: false };
}
