import { escapeHTML } from "./contract.js";

// Only generated head markup enters this function. The ZIP reader never
// supplies HTML. The site address stays outside the reusable package.
export function destination(input: string, digest?: string) {
  const page = new URL(input);
  if (
    !/^https:\/\//i.test(input) ||
    /[\\\s?#@]/.test(input) ||
    page.hostname.length > 253 ||
    page.hostname
      .split(".")
      .some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
    page.port ||
    page.username ||
    page.password ||
    !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(page.hostname) ||
    /\.(localhost|local|internal|invalid|test|example|onion|home|lan|corp|intranet|arpa)$/.test(
      page.hostname,
    ) ||
    !/^\/[a-zA-Z0-9._~/-]*$/.test(page.pathname) ||
    /\/(?:_emdash|api|admin|studio|owner|private)(?:\/|$)/i.test(
      page.pathname,
    ) ||
    page.href.length > 2000
  )
    throw Error(
      "Use a public HTTPS page address without credentials, spaces, queries or fragments.",
    );
  const folder = new URL(".", page).href;
  const image = folder + "social-1200x630.png";
  const check = digest
    ? "https://share.loftwah.com/#preview?" +
      new URLSearchParams({ page: page.href, image, sha256: digest })
    : undefined;
  return { folder, image, check };
}
export function siteMarkup(input: string, template: string, digest?: string) {
  const { folder, image, check } = destination(input, digest);
  const html = template
    .replaceAll('href="./', 'href="' + escapeHTML(folder))
    .replace(
      'property="og:image" content="REPLACE_WITH_DEPLOYED_ORIGIN/social-1200x630.png"',
      'property="og:image" content="' + escapeHTML(image) + '"',
    )
    .replace(/<!-- Set an absolute HTTPS social image URL .*?-->\n/, "");
  return { html, folder, check };
}
