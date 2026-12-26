/* SPDX-License-Identifier: Apache-2.0 */
import { register } from "ol/proj/proj4";
import proj4 from "proj4";

const CONUS_ALBERS =
  "+proj=aea +lat_0=23 +lon_0=-96 +lat_1=29.5 +lat_2=45.5 +x_0=0 +y_0=0 +datum=NAD83 +units=m +no_defs +type=crs";

let registered = false;

export function ensureEqualArea(code: string): string {
  if (!registered) {
    proj4.defs("EPSG:5070", CONUS_ALBERS);
    register(proj4);
    registered = true;
  }
  return code;
}
