// @ts-check
// The entry of the front module base/page-api (#246): the page globals it offers to the other modules, each
// with its JSDoc. Types only: no page loads this file. It offers no page global of its own: the engine's
// channels reach the page as `window.api` (apps/desktop/host/preload.js, apps/web/renderer/api-http.js),
// typed by packages/contract/page-globals.js from the contract. How a module offers a global:
// docs/agents/renderer/loading-and-composition.md.
/* eslint no-unused-vars: 0 */

/** The globals base/page-api offers: none (window.api is typed by page-globals.js). */
const PageApiEntry = {};
