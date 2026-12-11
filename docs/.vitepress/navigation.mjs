/** Build VitePress navigation from the source-preserving page manifest. */

function pageHref(page) {
  const path = page.path.replace(/\.md$/i, "");
  if (path === "index") return "/";
  if (path.endsWith("/index")) return `/${path.slice(0, -"/index".length)}/`;
  return `/${path}`;
}

/** @param {{pages: Array<{path: string, title: string, group?: string}>}} manifest */
export function createNavigation(manifest) {
  if (!manifest || !Array.isArray(manifest.pages)) {
    throw new TypeError("The book manifest must contain an ordered pages array.");
  }

  const groups = [];
  for (const page of manifest.pages) {
    const label = page.group || "Book";
    let group = groups.at(-1);
    if (!group || group.text !== label) {
      group = { text: label, collapsible: true, collapsed: true, items: [] };
      groups.push(group);
    }
    group.items.push({ text: page.title, link: pageHref(page) });
  }

  const landing = manifest.pages.find((page) => page.path === "index.md");
  const formulaIndex = manifest.pages.find((page) => /formula index/i.test(page.title));
  const nav = [];
  if (landing) nav.push({ text: "Start", link: "/" });
  if (landing) nav.push({ text: "Contents", link: `${pageHref(landing)}#contents` });
  if (formulaIndex) nav.push({ text: "Formula index", link: `${pageHref(formulaIndex)}#sd-25` });

  return { nav, sidebar: [{ text: "System Design", items: groups }] };
}

/** Set the original section title in the browser tab and page metadata. */
export function createPageMetadata(manifest) {
  const titles = new Map(
    manifest.pages.map((page) => [page.path.replace(/\\/g, "/"), page.title]),
  );

  return (pageData) => {
    const path = String(pageData.relativePath).replace(/^\//, "").replace(/\\/g, "/");
    const title = titles.get(path);
    if (title) pageData.title = title;
  };
}
