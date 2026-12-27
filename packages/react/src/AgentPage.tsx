/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  AgentFacetSpec,
  AgentMapSpec,
  AgentPageSpec,
  Capabilities,
  DataSourceClientLike,
  FeatureCollection,
  MapViewSpec,
  QueryResponse,
  Registry,
  TemporalWindowResponse,
} from "@theodolite/core";
import {
  columnLabelsFromRegistry,
  hideRestrictedFor,
  omitResponseColumns,
  restrictedResponseKeys,
  softRenderResponseKeys,
  withRestrictedFieldsOmitted,
} from "@theodolite/query";
import { AgentMapSelector } from "./AgentMapSelector";
import { ChoroplethMap } from "./ChoroplethMap";
import { VectorOverlayMap } from "./VectorOverlayMap";
import { ResultTimelineChart } from "./ResultTimelineChart";
import { ResultTopNPanel } from "./ResultTopNPanel";
import { settleKeyed, withoutKey } from "./settled";

/**
 * Ceiling on a "See all" requery's expanded `limit`. Re-issue with
 * `min(total, cap)`, never `limit: total` unconditionally -- a facet with a
 * genuinely large total (the product's own "top 10 of 3,412" example) pulled
 * into the browser at once is a real payload/render-cost concern before it's
 * ever a cursor-pagination concern. Cursor-based pagination is deliberately NOT built here; a capped re-fetch
 * is the right first cut.
 */
const SEE_ALL_CAP = 500;

/**
 * A curated, read-only "Agent page" composition (see
 * docs/design/m23-agent-page.md): a choropleth map stage plus N facet
 * panels (each a `topN` list by default, or a `timeline` chart when the
 * facet declares `kind: "timeline"`),
 * all cross-filtered through one shared `selectedGeoid`.
 *
 * Distinct from `QueryWorkbench` (the free-form analyst editor): it renders the
 * chrome-free presentational renderers (`ChoroplethMap`, `ResultTopNPanel`)
 * directly and exposes NO query-builder chrome and NO panel add/remove/
 * reposition/dataset-select affordance -- it is meant to back a visitor-facing
 * page, not an editor.
 *
 * It holds the `client` and fetches its own registry/capabilities/features/
 * per-dataset responses. Each facet's `ResultTopNPanel` gets a real `onSeeAll`:
 * clicking it re-issues that facet's dataset query with an expanded (capped)
 * `limit` and swaps in the wider response -- NOT the same truncated rows the
 * fallback `Table view ->` re-renders.
 * The requery reuses the exact same restricted-field/column gating as the
 * initial fetch below (`withRestrictedFieldsOmitted` / `hideRestrictedFor` /
 * `omitResponseColumns`) -- this file has a documented PII/suppression-bypass
 * history; a requery path that skipped those gates would silently reopen
 * that exact class of bug for an un-entitled viewer clicking "See all". Real
 * per-entity facet data binding is out of scope here.
 */
export function AgentPage({
  client,
  spec,
}: {
  readonly client: DataSourceClientLike;
  readonly spec: AgentPageSpec;
}) {
  const [selectedGeoid, setSelectedGeoid] = useState<string | undefined>();
  // Which curated map option the visitor has chosen (#81). Undefined until the
  // first interaction; the active-option resolution below falls back to the
  // spec's `defaultOptionId`, then the first option, so the choropleth is never
  // undefined while a `mapSelector` is present. No-op when the page has none.
  const [selectedMapOptionId, setSelectedMapOptionId] = useState<
    string | undefined
  >();
  const [responses, setResponses] = useState<
    Readonly<Record<string, QueryResponse>>
  >({});
  const [features, setFeatures] = useState<FeatureCollection | undefined>();
  const [registry, setRegistry] = useState<Registry | undefined>();
  const [capabilities, setCapabilities] = useState<Capabilities | undefined>();
  const [registryReady, setRegistryReady] = useState(false);
  const [projectionCode, setProjectionCode] = useState("EPSG:5070");
  const [error, setError] = useState<string | undefined>();
  // Per-facet "See all" requery results, keyed by facet.id --
  // NOT by dataset.id. AgentFacetSpec.datasetId carries no uniqueness
  // constraint at the type level, so two facets could in theory reference the
  // same dataset; keying by facet.id guarantees one facet's expansion can
  // never leak into or overwrite a sibling facet's displayed response even in
  // that edge case.
  const [expandedResponses, setExpandedResponses] = useState<
    Readonly<Record<string, QueryResponse>>
  >({});
  // kind: "timeline" facets' fetched responses, keyed by facet.id -- parallel
  // to `responses` (keyed by dataset.id), since a timeline facet has no
  // datasetId at all.
  const [temporalResponses, setTemporalResponses] = useState<
    Readonly<Record<string, TemporalWindowResponse>>
  >({});
  // Per-request rejections, so one rejected response (e.g. refused by the
  // client's response validators) shows its own error state without
  // discarding its valid siblings. Keyed like the response maps they shadow:
  // dataset.id for dataset queries, facet.id for timeline facets.
  const [datasetErrors, setDatasetErrors] = useState<
    Readonly<Record<string, string>>
  >({});
  const [temporalErrors, setTemporalErrors] = useState<
    Readonly<Record<string, string>>
  >({});
  // In-flight guard so a double-click on "See all" cannot fire two overlapping
  // requeries for the same facet. A ref (not state) because it never needs to
  // trigger a render on its own -- the loading affordance is "nothing changes
  // yet", not a spinner. Replaced (not cleared) on a client swap: each
  // requery releases its marker from the set it was added to, so a swapped-
  // out client's requery settling late cannot release the new client's
  // marker for the same facet.
  const expandingFacetIdsRef = useRef<Set<string>>(new Set());
  // The client whose registry+capabilities have actually resolved. Tracked in a
  // ref set SYNCHRONOUSLY (not via setState, which batches) so the data effects
  // below can tell, within the SAME commit as a `client` prop swap, that the new
  // client is not ready yet. `registryReady` alone cannot do this: all three
  // client-dependent effects fire in one commit off the render's already-
  // captured `registryReady` (still true from the prior client), and
  // setRegistryReady(false) does not retroactively change that captured value --
  // so a query would fire against the new client using the old client's gating
  // decisions before the new client's capabilities resolve.
  const readyClientRef = useRef<DataSourceClientLike | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    // A new client's registry/capabilities are not this page's yet: drop the
    // ready flag AND synchronously mark no client ready, so nothing renders/
    // exports/queries against the previous client's entitlement while the
    // refetch is in flight. Also drop any "See all" expansions from the OLD
    // client: without this, a facet expanded under client A keeps rendering
    // A's rows (and A's gating decisions) after a swap to client B, even
    // though B's registry/capabilities have not resolved yet -- the same class
    // of cross-client staleness the ready-flag reset above prevents for the
    // initial fetch. Also drop the already-fetched map/facet data itself:
    // without this, client A's rows keep rendering (re-gated through client
    // A's still-current `capabilities`) until client B's own dataset-fetch
    // effect resolves, even though that effect cannot start until
    // registryReady flips back to true for B. Also drop any timeline facets'
    // fetched responses -- the identical staleness class closed for
    // responses/features, which the per-client timeline state would otherwise
    // reopen.
    setRegistryReady(false);
    readyClientRef.current = undefined;
    setExpandedResponses({});
    expandingFacetIdsRef.current = new Set();
    setResponses({});
    setFeatures(undefined);
    setTemporalResponses({});
    setDatasetErrors({});
    setTemporalErrors({});
    void (async () => {
      try {
        const [nextRegistry, nextCapabilities] = await Promise.all([
          client.registry(),
          client.capabilities(),
        ]);
        if (cancelled) {
          return;
        }
        setRegistry(nextRegistry);
        setCapabilities(nextCapabilities);
        setProjectionCode(
          nextCapabilities.projections?.equalArea ?? "EPSG:5070",
        );
        // Only now are BOTH registry and capabilities present: the invariant
        // that makes the export/visibility gates meaningful. Mark THIS client
        // ready synchronously before flipping registryReady, so the data
        // effects (which re-run when registryReady flips true) see a ref that
        // already matches the current client. Data effects fire off this flag
        // (mirrors QueryWorkbench's registryReady), so no facet/map data is
        // fetched -- and therefore none rendered or exported -- until the gate
        // can enumerate restricted fields.
        readyClientRef.current = client;
        setRegistryReady(true);
      } catch (caught: unknown) {
        if (!cancelled) {
          setError(String(caught));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client]);

  // #81: resolve the active choropleth stage. With a `mapSelector`, the visitor
  // picks among author-curated options; the active option's `map` REPLACES the
  // static `spec.map`. Resolution is defensive -- an unknown/absent selection
  // falls back to the spec's `defaultOptionId`, then the first option, then the
  // static `map` -- so a hand-built spec with an empty `options` array (the
  // validator rejects that, but the type permits it) still degrades gracefully
  // rather than rendering nothing. Without a `mapSelector` it is exactly
  // `spec.map`, i.e. unchanged behavior.
  const mapSelector = spec.mapSelector;
  const activeMapOptionId =
    mapSelector &&
    (mapSelector.options.find((o) => o.id === selectedMapOptionId)?.id ??
      mapSelector.options.find((o) => o.id === mapSelector.defaultOptionId)
        ?.id ??
      mapSelector.options[0]?.id);
  const activeMap: AgentMapSpec | undefined = useMemo(() => {
    if (!mapSelector) {
      return spec.map;
    }
    const chosen =
      mapSelector.options.find((o) => o.id === activeMapOptionId) ??
      mapSelector.options[0];
    return chosen?.map ?? spec.map;
  }, [mapSelector, activeMapOptionId, spec.map]);
  // Stable across option switches (every curated option carries a `map`), so
  // the boundary-feature effect below depends on THIS, not on `activeMap`'s
  // per-option identity -- switching option must not refetch features.
  const hasChoroplethStage = activeMap !== undefined;

  const { level, vintage } = spec.geography;
  const geometryKind = spec.geometryKind;
  // Geometry exists only for levels the backend advertises in
  // `capabilities.levels` (data-source contract §4). A page whose geography
  // level is not advertised -- e.g. one keyed by a non-geographic entity
  // level -- has no map layer: requesting features for it would only fail,
  // so the map renders an explicit "no map" state instead of an error.
  const mapLevelAdvertised = capabilities?.levels.includes(level) === true;
  useEffect(() => {
    if (!registryReady || readyClientRef.current !== client) {
      return;
    }
    // No choropleth stage (overlay-only page) ⇒ no boundary features to fetch.
    // `activeMap` (#81) folds in the mapSelector's current option, but boundary
    // features depend only on the page-level geography (level/vintage/geometry)
    // the options all share -- switching option re-colors already-fetched
    // features, it does NOT refetch them.
    if (!mapLevelAdvertised || !hasChoroplethStage) {
      setFeatures(undefined);
      return;
    }
    let cancelled = false;
    void client
      .features(level, vintage, geometryKind)
      .then((next) => {
        if (!cancelled) {
          setFeatures(next);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setFeatures(undefined);
          setError(String(caught));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    client,
    level,
    vintage,
    geometryKind,
    registryReady,
    mapLevelAdvertised,
    hasChoroplethStage,
  ]);

  const datasets = spec.datasets;
  useEffect(() => {
    if (!registryReady || readyClientRef.current !== client) {
      return;
    }
    let cancelled = false;
    // Strip restricted fields from each untrusted dataset's query before it
    // goes on the wire for an un-entitled viewer -- both the `where` tree (a
    // restricted-field filter is a suppression-bypass oracle even though the
    // column is dropped at display) AND the `select` set itself (a
    // restricted field's actual VALUE must not cross the wire at all for a
    // public viewer, not just be hidden after the fact). registryReady
    // guarantees registry+capabilities are resolved here. A dataset whose
    // ENTIRE select is restricted is dropped from this fetch entirely rather
    // than dispatched with an empty select -- nothing in the validated-spec
    // contract (querySpecFromUnknown) anticipates that wire shape, and the
    // facet/map simply has nothing non-restricted left to show for this
    // viewer, so it stays on its existing Loading fallback.
    const gateFields = hideRestrictedFor(capabilities);
    const toDispatch = datasets
      .map((dataset) => ({
        id: dataset.id,
        query: gateFields
          ? withRestrictedFieldsOmitted(dataset.query, registry)
          : dataset.query,
      }))
      .filter(({ query }) => query.select.length > 0);
    // Each dataset settles independently: a rejected response marks only its
    // own dataset as failed, and its valid siblings still render. A rejection
    // is shown as soon as it happens, not after a slow sibling settles.
    let reportedRejection = false;
    void settleKeyed(
      toDispatch.map(
        ({ id, query }) => [id, () => client.query(query)] as const,
      ),
      {
        onRejected: (id, message) => {
          if (cancelled) {
            return;
          }
          setResponses((prev) => withoutKey(prev, id));
          setDatasetErrors((prev) => ({ ...prev, [id]: message }));
          if (!reportedRejection) {
            reportedRejection = true;
            setError(message);
          }
        },
      },
    ).then(({ values, errors, firstError }) => {
      if (!cancelled) {
        setResponses(values);
        setDatasetErrors(errors);
        setError(firstError);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, datasets, registryReady, capabilities, registry]);

  // Timeline facets fetch from a separate endpoint (DataSourceClientLike.
  // temporalWindow(), not /query), so they get their own effect rather than
  // folding into the dataset-fetch effect above -- same reasoning PanelTile
  // uses to take a separate temporalResponse prop instead of forcing
  // the data through `response`. No restricted-field/column gating applied
  // here: the temporal-window endpoint already nulls its own dollar fields
  // server-side when the viewer is money-gated, and ResultTimelineChart
  // has no CSV-export surface to additionally gate.
  const timelineFacets = useMemo(
    () =>
      (spec.facets ?? []).filter(
        (
          facet,
        ): facet is AgentFacetSpec & {
          readonly temporalRef: NonNullable<AgentFacetSpec["temporalRef"]>;
        } => facet.kind === "timeline" && facet.temporalRef !== undefined,
      ),
    [spec.facets],
  );
  useEffect(() => {
    if (!registryReady || readyClientRef.current !== client) {
      return;
    }
    let cancelled = false;
    // Same per-facet containment as the dataset fetch above.
    let reportedRejection = false;
    void settleKeyed(
      timelineFacets.map(
        (facet) =>
          [facet.id, () => client.temporalWindow(facet.temporalRef)] as const,
      ),
      {
        onRejected: (id, message) => {
          if (cancelled) {
            return;
          }
          setTemporalResponses((prev) => withoutKey(prev, id));
          setTemporalErrors((prev) => ({ ...prev, [id]: message }));
          if (!reportedRejection) {
            reportedRejection = true;
            setError(message);
          }
        },
      },
    ).then(({ values, errors, firstError }) => {
      if (!cancelled) {
        setTemporalResponses(values);
        setTemporalErrors(errors);
        setError(firstError);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, timelineFacets, registryReady]);

  const columnLabels = useMemo(
    () => columnLabelsFromRegistry(registry),
    [registry],
  );

  // Restricted response-column keys per dataset, joined through each dataset's
  // ACTUAL selects (not the canonical alias) so an untrusted, non-canonical
  // `as` cannot dodge the omit set.
  const restrictedByDataset = useMemo(() => {
    const map: Record<string, readonly string[]> = {};
    for (const dataset of datasets) {
      map[dataset.id] = restrictedResponseKeys(registry, dataset.query.select);
    }
    return map;
  }, [datasets, registry]);

  // Bucketed-field soft-render keys per dataset (honoring suppression
  // classes: hide/bucket/soft-render) -- same per-dataset join pattern as
  // restrictedByDataset above, joined through each dataset's ACTUAL selects
  // for the identical non-canonical-alias reason restrictedResponseKeys
  // already documents.
  const softRenderByDataset = useMemo(() => {
    const map: Record<string, readonly string[]> = {};
    for (const dataset of datasets) {
      map[dataset.id] = softRenderResponseKeys(registry, dataset.query.select);
    }
    return map;
  }, [datasets, registry]);

  // Visibility gate: an un-entitled viewer (public tier, or capabilities not
  // resolved) must never see restricted columns -- drop them from BOTH the
  // rendered table/top-N and the map, not just from export
  // Entitled viewers keep the columns
  // visible; whether they can EXPORT them is the separate omit gate below.
  const hideRestricted = hideRestrictedFor(capabilities);
  const displayResponses = useMemo(() => {
    if (!hideRestricted) {
      return responses;
    }
    const out: Record<string, QueryResponse> = {};
    for (const [id, response] of Object.entries(responses)) {
      out[id] = omitResponseColumns(response, restrictedByDataset[id] ?? []);
    }
    return out;
  }, [responses, hideRestricted, restrictedByDataset]);

  // Export gate, per dataset: fail closed (only an explicit
  // restrictedFieldsExportable === true lets restricted fields through). For an
  // un-entitled viewer the columns are already gone from displayResponses, so
  // these keys are a harmless no-op; for an entitled-but-not-export viewer they
  // keep restricted data on screen yet out of CSV/GeoJSON.
  const exportable = capabilities?.export?.restrictedFieldsExportable === true;
  const omitByDataset = useMemo(() => {
    const map: Record<string, readonly string[]> = {};
    for (const dataset of datasets) {
      map[dataset.id] = exportable
        ? []
        : (restrictedByDataset[dataset.id] ?? []);
    }
    return map;
  }, [datasets, exportable, restrictedByDataset]);

  const exportFormats = capabilities?.export?.formats;

  // Re-issue a facet's dataset query with an expanded (capped)
  // limit, applying the IDENTICAL restricted-field/column gating the initial
  // fetch effect above uses -- see this component's doc comment for why that
  // parity is a security requirement here, not a style preference.
  function runSeeAll(facet: AgentFacetSpec): void {
    if (expandingFacetIdsRef.current.has(facet.id)) {
      return; // already in flight for this facet -- ignore the extra click
    }
    // Only ever called for a kind: "topN"-or-absent facet (the only
    // onSeeAll call site is inside that render branch) -- datasetId is
    // required for that case, guarded here for type-safety against a
    // hand-constructed spec that violates it.
    const datasetId = facet.datasetId;
    if (!datasetId) {
      return;
    }
    const dataset = datasets.find((d) => d.id === datasetId);
    const current = displayResponses[datasetId];
    if (!dataset || !current || !registryReady) {
      return;
    }
    const requestingClient = client;
    const gateFields = hideRestrictedFor(capabilities);
    const expandedQuery = {
      ...dataset.query,
      limit: Math.min(current.total, SEE_ALL_CAP),
    };
    const queryToSend = gateFields
      ? withRestrictedFieldsOmitted(expandedQuery, registry)
      : expandedQuery;
    // Same skip-dispatch decision as the initial fetch effect: if nothing
    // non-restricted survives, there is nothing to expand to. In practice
    // `current` above already implies a prior successful fetch with a
    // non-empty stripped select for this same dataset, so this is a defensive guard against that invariant changing, not a path
    // expected to trigger today.
    if (queryToSend.select.length === 0) {
      return;
    }
    const inFlight = expandingFacetIdsRef.current;
    inFlight.add(facet.id);
    void client
      .query(queryToSend)
      .then((result) => {
        // A client swap mid-flight must not let a stale requery write into
        // the NEW client's page (same discipline as the initial fetch effect).
        if (readyClientRef.current !== requestingClient) {
          return;
        }
        const gated = hideRestrictedFor(capabilities)
          ? omitResponseColumns(result, restrictedByDataset[datasetId] ?? [])
          : result;
        setExpandedResponses((prev) => ({ ...prev, [facet.id]: gated }));
      })
      .catch((caught: unknown) => {
        // Same client gate as the success path: a swapped-out client's
        // rejection must not surface in the new client's page.
        if (readyClientRef.current !== requestingClient) {
          return;
        }
        setError(String(caught));
      })
      .finally(() => {
        // `inFlight` is the requesting client's set; after a swap it is no
        // longer the current one, so this cannot release the new client's
        // marker for the same facet.
        inFlight.delete(facet.id);
      });
  }

  // The choropleth stage is optional: an overlay-only page has none, so these
  // stay undefined and the choropleth block below renders a placeholder
  // instead. `activeMap` (#81) is the mapSelector's current option when present,
  // else the static `spec.map` -- so the selector drives the rendered dataset,
  // measure and basemap uniformly through this one derivation.
  const mapResponse = activeMap
    ? displayResponses[activeMap.datasetId]
    : undefined;
  const mapView: MapViewSpec | undefined = activeMap
    ? {
        basemap: activeMap.basemap ?? "osm",
        ...(activeMap.measureKey ? { measureKey: activeMap.measureKey } : {}),
      }
    : undefined;
  const entityLabel = spec.entity.name ?? spec.entity.geoid;

  return (
    <section className="agent-page">
      <header className="agent-page-header">
        <h2>{spec.title}</h2>
        <p className="agent-page-entity">
          {spec.entity.kind ? (
            <span className="agent-page-entity-kind">{spec.entity.kind}</span>
          ) : null}
          <span className="agent-page-entity-name">{entityLabel}</span>
        </p>
      </header>
      {error ? <p role="alert">{error}</p> : null}
      {mapSelector && activeMapOptionId !== undefined ? (
        // #81: visitor-facing measure/dataset selector. Rendered only when the
        // author curated a `mapSelector`; its choice drives `activeMap` above.
        <AgentMapSelector
          selector={mapSelector}
          selectedOptionId={activeMapOptionId}
          onSelect={setSelectedMapOptionId}
        />
      ) : null}
      <div className="agent-page-map">
        {activeMap === undefined ? (
          // Overlay-only page: no choropleth stage. An honest "coming" note in
          // place of the map, NOT an error -- the overlay below is the content.
          <p className="agent-page-map-placeholder">
            Area demographics map coming soon.
          </p>
        ) : registryReady && !mapLevelAdvertised ? (
          <p>No map is available for this view.</p>
        ) : mapResponse && features && mapView ? (
          // #4275: when the page ALSO carries vector overlays, draw them ON the
          // choropleth canvas (choropleth BENEATH the overlays) via one
          // VectorOverlayMap — keeping its #59-F layer-control panel — instead of
          // a separate overlay region. A choropleth-only page keeps ChoroplethMap.
          spec.layers ? (
            <VectorOverlayMap
              choropleth={{
                features,
                response: mapResponse,
                measureKey: activeMap.measureKey,
              }}
              layers={spec.layers.layers}
              basemap={spec.layers.basemap ?? activeMap.basemap ?? "none"}
              // Conditional spread (not a raw pass): under exactOptionalPropertyTypes
              // an explicit `undefined` is not assignable to these optional props.
              {...(spec.layers.basemapOptions
                ? { basemapOptions: spec.layers.basemapOptions }
                : {})}
              {...(spec.layers.catchmentOptions
                ? { catchmentOptions: spec.layers.catchmentOptions }
                : {})}
              projectionCode={spec.layers.projectionCode ?? projectionCode}
            />
          ) : (
            <ChoroplethMap
              features={features}
              response={mapResponse}
              projectionCode={projectionCode}
              selectedGeoid={selectedGeoid}
              mapView={mapView}
              onSelect={setSelectedGeoid}
            />
          )
        ) : datasetErrors[activeMap.datasetId] !== undefined ? (
          <p role="alert">Could not load map data.</p>
        ) : (
          <p>Loading map...</p>
        )}
      </div>
      {spec.layers && activeMap === undefined ? (
        // Overlay-ONLY page (no choropleth stage): the overlay is its own region.
        // When a choropleth map IS present, the overlays are composited onto that
        // canvas above (#4275), so this separate region is intentionally omitted.
        <div className="agent-page-overlay">
          <VectorOverlayMap
            layers={spec.layers.layers}
            basemap={spec.layers.basemap ?? "none"}
            {...(spec.layers.basemapOptions
              ? { basemapOptions: spec.layers.basemapOptions }
              : {})}
            {...(spec.layers.catchmentOptions
              ? { catchmentOptions: spec.layers.catchmentOptions }
              : {})}
            projectionCode={spec.layers.projectionCode ?? projectionCode}
          />
        </div>
      ) : null}
      <div className="agent-page-facets">
        {(spec.facets ?? []).map((facet) => {
          if (facet.kind === "timeline") {
            const temporalResponse = temporalResponses[facet.id];
            return (
              <section className="agent-page-facet" key={facet.id}>
                <h3>{facet.title}</h3>
                {temporalResponse ? (
                  <ResultTimelineChart
                    response={temporalResponse}
                    selectedKey={selectedGeoid}
                    onSelect={setSelectedGeoid}
                  />
                ) : temporalErrors[facet.id] !== undefined ? (
                  <p role="alert">Could not load {facet.title}.</p>
                ) : (
                  <p>Loading {facet.title}...</p>
                )}
              </section>
            );
          }
          const datasetId = facet.datasetId;
          // An expanded ("See all") result, once one exists for this facet,
          // supersedes the original truncated response -- ResultTopNPanel's
          // own `moreRowsExist` check naturally hides the button once the
          // response it's given already carries every row up to the cap.
          const response =
            expandedResponses[facet.id] ??
            (datasetId ? displayResponses[datasetId] : undefined);
          return (
            <section className="agent-page-facet" key={facet.id}>
              <h3>{facet.title}</h3>
              {response ? (
                <ResultTopNPanel
                  response={response}
                  selectedGeoid={selectedGeoid}
                  onSelect={setSelectedGeoid}
                  onSeeAll={() => runSeeAll(facet)}
                  columnLabels={columnLabels}
                  omitCsvKeys={(datasetId && omitByDataset[datasetId]) || []}
                  features={features}
                  exportFormats={exportFormats}
                  softRenderKeys={
                    (datasetId && softRenderByDataset[datasetId]) || []
                  }
                />
              ) : datasetId && datasetErrors[datasetId] !== undefined ? (
                <p role="alert">Could not load {facet.title}.</p>
              ) : (
                <p>Loading {facet.title}...</p>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
