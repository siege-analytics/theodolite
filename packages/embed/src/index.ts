/* SPDX-License-Identifier: Apache-2.0 */
export {
  mount,
  resolveClient,
  setDataSourceClientFactory,
  type DataSourceClientFactory,
  type MountOptions,
} from "./mount";
export { defineTheodoliteDashboard, THEODOLITE_DASHBOARD_TAG } from "./element";

import { defineTheodoliteDashboard } from "./element";

// The published bundle can be consumed as `<script type="module" src="...">`
// with no host-page wrapper script (a host template may load it directly)
// -- so registration must happen as an import side
// effect here, not be left for the caller to invoke. defineTheodoliteDashboard()
// is idempotent against re-registration by this same module (checks
// customElements.get() first), but customElements.define() still throws
// synchronously if some other script on the host page already claimed the
// "theodolite-dashboard" tag under a different class -- a module-level
// throw here would abort evaluation of the whole bundle (mount/exports
// included), not just registration. Caught and logged instead, so a tag
// collision degrades to "the custom element doesn't work" rather than
// "nothing in this bundle works."
try {
  defineTheodoliteDashboard();
} catch (error) {
  console.error(
    "theodolite-embed: failed to register <theodolite-dashboard>",
    error,
  );
}
