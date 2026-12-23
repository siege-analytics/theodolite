/* SPDX-License-Identifier: Apache-2.0 */
import {
  defineTheodoliteDashboard,
  THEODOLITE_DASHBOARD_TAG,
} from "@theodolite/embed";
import "./style.css";

defineTheodoliteDashboard();

const host = document.getElementById("host");
if (!host) {
  throw new Error("missing #host");
}

const el = document.createElement(THEODOLITE_DASHBOARD_TAG);
el.setAttribute("data-source-url", window.location.origin);
host.append(el);
