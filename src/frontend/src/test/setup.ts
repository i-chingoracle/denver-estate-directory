import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

/**
 * Generated Caffeine components carry `data-ocid` hooks rather than stable
 * roles for every surface, so the test-id attribute is configured once here
 * instead of each test reaching for a brittle selector.
 */
configure({ testIdAttribute: "data-ocid" });

/**
 * jsdom does not implement the Pointer Capture API that Radix UI's Select
 * calls when its trigger is clicked, so opening a Select throws
 * `target.hasPointerCapture is not a function`. These no-op shims let the
 * admin category Select be driven like a real user would.
 */
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false;
}
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
}
if (!Element.prototype.releasePointerCapture) {
  Element.prototype.releasePointerCapture = () => {};
}
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

// Vitest globals are off, so Testing Library's automatic cleanup does not run.
// Without this, each render accumulates in the same document and queries match
// elements from earlier tests.
afterEach(() => {
  cleanup();
});
