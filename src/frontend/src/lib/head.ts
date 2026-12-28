/**
 * Client-side head metadata application.
 *
 * The static HTML written by the prerender step already carries the correct
 * per-route tags for crawlers that do not execute JavaScript. This module keeps
 * the browser's `document.head` in sync after client-side navigation, so the
 * tab title, canonical link, and share tags match the route the visitor is
 * actually looking at.
 *
 * It deliberately does not use a head-management library: the app has a
 * hand-assembled TanStack Router tree and no head library installed.
 */

import type { RouteHead } from "@/lib/seo";
import { serializeJsonLd } from "@/lib/structured-data";

/** Create or update a `<meta>` tag identified by `name` or `property`. */
function setMeta(
  attribute: "name" | "property",
  key: string,
  content: string,
): void {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`,
  );
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

/** Create or update the single `<link rel="canonical">` tag. */
function setCanonical(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>(
    'link[rel="canonical"]',
  );
  if (!element) {
    element = document.createElement("link");
    element.setAttribute("rel", "canonical");
    document.head.appendChild(element);
  }
  element.setAttribute("href", href);
}

/** Apply a route's metadata to the live document head. */
export function applyRouteHead(head: RouteHead): void {
  if (typeof document === "undefined") return;

  document.title = head.title;
  setMeta("name", "description", head.description);
  setMeta("name", "robots", head.robots);
  setCanonical(head.canonical);

  setMeta("property", "og:title", head.title);
  setMeta("property", "og:description", head.description);
  setMeta("property", "og:type", head.ogType);
  setMeta("property", "og:url", head.canonical);
  setMeta("property", "og:image", head.image);
  setMeta("property", "og:image:alt", head.imageAlt);

  setMeta("name", "twitter:card", "summary_large_image");
  setMeta("name", "twitter:title", head.title);
  setMeta("name", "twitter:description", head.description);
  setMeta("name", "twitter:image", head.image);
}

/**
 * Replace the document's JSON-LD blocks with the given nodes.
 *
 * The prerendered HTML already carries the same structured data for crawlers;
 * this keeps it correct after client-side navigation. Only the blocks this
 * module owns are removed, so unrelated JSON-LD is left untouched.
 */
export function applyJsonLd(nodes: Array<Record<string, unknown>>): void {
  if (typeof document === "undefined") return;

  for (const element of document.head.querySelectorAll(
    'script[type="application/ld+json"][data-route-jsonld]',
  )) {
    element.remove();
  }

  for (const node of nodes) {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.setAttribute("data-route-jsonld", "");
    script.textContent = serializeJsonLd(node);
    document.head.appendChild(script);
  }
}
