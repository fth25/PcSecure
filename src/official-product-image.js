const VENDOR_DOMAINS = new Map([
  ["intel", ["intel.com"]],
  ["amd", ["amd.com"]],
  ["nvidia", ["nvidia.com"]],
  ["asus", ["asus.com"]],
  ["msi", ["msi.com"]],
  ["gigabyte", ["gigabyte.com"]],
  ["evga", ["evga.com"]]
]);

const cache = new Map();

function vendorDomain(vendor, name) {
  const identity = `${vendor || ""} ${name || ""}`.toLowerCase();
  for (const [label, domains] of VENDOR_DOMAINS) {
    if (identity.includes(label)) return domains[0];
  }
  if (identity.includes("advanced micro devices") || identity.includes("ati")) return "amd.com";
  return null;
}

function isAllowedImageUrl(value, domain) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function extractOfficialImageUrl(html, domain) {
  const normalizedHtml = html
    .replaceAll("&quot;", "\"")
    .replaceAll("&#34;", "\"");
  const matches = [...normalizedHtml.matchAll(/"murl":"([^"]+)"/g)];
  for (const match of matches) {
    const value = match[1]
      .replaceAll("\\/", "/")
      .replaceAll("\\u002f", "/")
      .replaceAll("&amp;", "&");
    if (isAllowedImageUrl(value, domain)) return value;
  }
  return null;
}

function extractOfficialPageUrl(html, domain) {
  const normalizedHtml = html
    .replaceAll("&amp;", "&")
    .replaceAll("&quot;", "\"");
  const matches = [...normalizedHtml.matchAll(/href="(https:\/\/[^"]+)"/g)];
  return matches
    .map((match) => match[1])
    .find((value) => {
      try {
        const url = new URL(value);
        return url.hostname === domain || url.hostname.endsWith(`.${domain}`);
      } catch {
        return false;
      }
    });
}

function extractOpenGraphImage(html, domain) {
  const matches = [
    ...html.matchAll(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/gi),
    ...html.matchAll(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/gi)
  ];
  return matches
    .map((match) => match[1].replaceAll("&amp;", "&"))
    .find((value) => isAllowedImageUrl(value, domain));
}

function knownOfficialProductPages(domain, name) {
  const identity = name.toLowerCase();
  if (domain === "amd.com") {
    const match = identity.match(/ryzen\s+([3579])\s+(\d{4,5}[a-z0-9]*)/i);
    if (match) {
      const series = `${match[2][0]}000-series`;
      return [`https://www.amd.com/en/products/processors/desktops/ryzen/${series}/amd-ryzen-${match[1]}-${match[2].toLowerCase()}.html`];
    }
  }
  if (domain === "nvidia.com") {
    const match = identity.match(/rtx\s+(30|40|50)(\d{2})/i);
    if (match) {
      const model = `rtx-${match[1]}${match[2]}`;
      const family = `${match[1]}-series`;
      return [
        `https://www.nvidia.com/en-us/geforce/graphics-cards/${family}/${model}/`,
        `https://www.nvidia.com/en-us/geforce/graphics-cards/${family}/${model}-${model}ti/`
      ];
    }
  }
  return [];
}

async function downloadImage(imageUrl, controller) {
  const imageResponse = await fetch(imageUrl, {
    headers: { "user-agent": "PCSecure/1.0", accept: "image/*" },
    signal: controller.signal
  });
  const contentType = imageResponse.headers.get("content-type") || "";
  const contentLength = Number(imageResponse.headers.get("content-length") || 0);
  if (!imageResponse.ok || !contentType.startsWith("image/") || contentLength > 4_000_000) return null;
  const bytes = Buffer.from(await imageResponse.arrayBuffer());
  if (bytes.length > 4_000_000) return null;
  return `data:${contentType.split(";")[0]};base64,${bytes.toString("base64")}`;
}

export async function findOfficialProductImage({ vendor, name }) {
  const domain = vendorDomain(vendor, name);
  if (!domain || typeof name !== "string" || name.trim().length < 3) return null;
  const key = `${domain}:${name.trim().toLowerCase()}`;
  if (cache.has(key)) return cache.get(key);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const query = encodeURIComponent(`site:${domain} "${name.trim()}"`);
    let imageUrl = null;
    for (const pageUrl of knownOfficialProductPages(domain, name.trim())) {
      const pageResponse = await fetch(pageUrl, {
        headers: { "user-agent": "PCSecure/1.0" },
        signal: controller.signal
      });
      if (pageResponse.ok) {
        imageUrl = extractOpenGraphImage(await pageResponse.text(), domain);
        if (imageUrl) break;
      }
    }
    if (!imageUrl) {
      const response = await fetch(`https://www.bing.com/search?q=${query}`, {
        headers: { "user-agent": "PCSecure/1.0" },
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`Image search failed (${response.status})`);
      const searchHtml = await response.text();
      const pageUrl = extractOfficialPageUrl(searchHtml, domain);
      if (pageUrl) {
        const pageResponse = await fetch(pageUrl, {
          headers: { "user-agent": "PCSecure/1.0" },
          signal: controller.signal
        });
        if (pageResponse.ok) imageUrl = extractOpenGraphImage(await pageResponse.text(), domain);
      }
    }
    if (!imageUrl) {
      const imageSearch = await fetch(`https://www.bing.com/images/search?q=${query}`, {
        headers: { "user-agent": "PCSecure/1.0" },
        signal: controller.signal
      });
      if (imageSearch.ok) imageUrl = extractOfficialImageUrl(await imageSearch.text(), domain);
    }
    if (!imageUrl) {
      cache.set(key, null);
      return null;
    }
    const dataUrl = await downloadImage(imageUrl, controller);
    cache.set(key, dataUrl);
    return dataUrl;
  } catch (error) {
    cache.set(key, null);
    console.warn(`Official product image lookup failed for ${name}: ${error.message}`);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export { extractOfficialImageUrl, extractOfficialPageUrl, isAllowedImageUrl };
