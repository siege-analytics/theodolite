/* SPDX-License-Identifier: Apache-2.0 */
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  Capabilities,
  DashboardFilter,
  DashboardSpec,
  DataSourceClientLike,
  FeatureCollection,
  GeometryKind,
  PanelKind,
  PanelSpec,
  QueryGroup,
  QueryResponse,
  QuerySpec,
} from "@theodolite/core";
import {
  applyDashboardFilters,
  parseAmountInput,
  builderFieldsFromRegistry,
  columnLabelsFromRegistry,
  dashboardFromUnknown,
  dashboardSnapshot,
  defaultLayoutForIndex,
  emptyQueryGroup,
  hideRestrictedFor,
  nextLayout,
  omitRestrictedWhere,
  restrictedExportKeys,
  softRenderResponseKeys,
  specFromParts,
} from "@theodolite/query";
import { DashboardCanvas } from "./DashboardCanvas";
import { DashboardFilterBar } from "./DashboardFilterBar";
import { DatasetQueryEditor } from "./DatasetQueryEditor";
import { sameGroup, toBuilderFields, toBuilderQuery } from "./queryBuilder";
import { settleKeyed, withoutKey } from "./settled";

export function QueryWorkbench({
  client,
  initialSpec,
  onSpecChange,
}: {
  readonly client: DataSourceClientLike;
  readonly initialSpec?: DashboardSpec | undefined;
  readonly onSpecChange?: ((spec: DashboardSpec) => void) | undefined;
}) {
  const [vintage, setVintage] = useState("2024");
  const [level, setLevel] = useState("county");
  const [limit, setLimit] = useState(5);
  const [selectedGeoid, setSelectedGeoid] = useState<string | undefined>();
  const [datasetWhere, setDatasetWhere] = useState<
    Readonly<Record<string, QueryGroup>>
  >({
    primary: emptyQueryGroup(),
    acs: emptyQueryGroup(),
  });
  const [queryDatasetId, setQueryDatasetId] = useState("primary");
  const [responses, setResponses] = useState<
    Readonly<Record<string, QueryResponse>>
  >({});
  // Per-dataset query rejections, keyed by dataset.id like `responses`.
  const [responseErrors, setResponseErrors] = useState<
    Readonly<Record<string, string>>
  >({});
  const [error, setError] = useState<string | undefined>();
  const [vintages, setVintages] = useState<readonly string[]>(["2024"]);
  const [levels, setLevels] = useState<readonly string[]>(["county"]);
  const [fields, setFields] = useState(
    builderFieldsFromRegistry({
      vocabularyVersion: "civic-ontology/1.x",
      fields: [],
      dimensions: [],
    }),
  );
  const [registryReady, setRegistryReady] = useState(false);
  const [registry, setRegistry] = useState<
    Awaited<ReturnType<DataSourceClientLike["registry"]>> | undefined
  >();
  const [features, setFeatures] = useState<FeatureCollection | undefined>();
  const [projectionCode, setProjectionCode] = useState("EPSG:5070");
  const [geometryKind, setGeometryKind] = useState<GeometryKind>("seat-box");
  const [editQuery, setEditQuery] = useState(false);
  const [geometryKinds, setGeometryKinds] = useState<readonly GeometryKind[]>([
    "seat-box",
    "point",
    "boundary",
  ]);
  const [panels, setPanels] = useState<PanelSpec[]>([]);
  const [placeGeoid, setPlaceGeoid] = useState("");
  const [minAmount, setMinAmount] = useState("");
  const [specDraft, setSpecDraft] = useState("");
  const [capabilities, setCapabilities] = useState<Capabilities | undefined>();
  const appliedInitial = useRef(false);
  // The client whose registry+capabilities have actually resolved, tracked in a
  // ref set SYNCHRONOUSLY so the data effects can tell -- within the same commit
  // as a `client` prop swap -- that the new client is not ready yet.
  // setRegistryReady(false) cannot: all client-dependent effects fire in one
  // commit off the render's already-captured `registryReady` (still true from
  // the prior client), so a query would otherwise fire against the new client
  // using the old client's gating before the new client's capabilities resolve.
  const readyClientRef = useRef<DataSourceClientLike | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    // On a client swap the previous client's capabilities are stale: drop the
    // ready flag AND synchronously mark no client ready so the data effects do
    // not fire new-client requests gated by the old client's entitlement until
    // the refetch resolves. Also drop the already-fetched panel data itself:
    // without this, client A's rows/features keep rendering until client B's
    // own fetch effects resolve, even though those effects cannot start until
    // registryReady flips back to true for B (same fix as AgentPage.tsx).
    setRegistryReady(false);
    readyClientRef.current = undefined;
    setResponses({});
    setResponseErrors({});
    setFeatures(undefined);
    void (async () => {
      try {
        const [nextRegistry, capabilities] = await Promise.all([
          client.registry(),
          client.capabilities(),
        ]);
        if (cancelled) {
          return;
        }
        setRegistry(nextRegistry);
        setCapabilities(capabilities);
        setFields(
          builderFieldsFromRegistry(nextRegistry, {
            hideRestricted: hideRestrictedFor(capabilities),
          }),
        );
        setVintages(capabilities.vintages ?? ["2024"]);
        setLevels(capabilities.levels ?? ["county"]);
        setProjectionCode(capabilities.projections?.equalArea ?? "EPSG:5070");
        if (
          capabilities.geometryKinds &&
          capabilities.geometryKinds.length > 0
        ) {
          setGeometryKinds(capabilities.geometryKinds);
        }
        const nextVintage = capabilities.vintages?.at(-1);
        const nextLevel = capabilities.levels?.[0];
        if (nextVintage) {
          setVintage(nextVintage);
        }
        if (nextLevel) {
          setLevel(nextLevel);
        }
        // Mark THIS client ready synchronously before flipping registryReady, so
        // the data effects (which re-run when registryReady flips true) see a ref
        // that already matches the current client.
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

  // Gate the FETCHED select set by entitlement, not just the builder dropdown:
  // a public viewer's default query must not request restricted fields
  // Fails closed via hideRestrictedFor when capabilities have not resolved;
  // queries only fire once registryReady, so capabilities are present by the
  // time this matters.
  const hideRestricted = hideRestrictedFor(capabilities);

  const spec = useMemo(() => {
    if (!registry) {
      return undefined;
    }
    return specFromParts({
      registry,
      geography: { level, vintage },
      where: datasetWhere["primary"] ?? emptyQueryGroup(),
      limit,
      hideRestricted,
    });
  }, [registry, level, vintage, datasetWhere, limit, hideRestricted]);

  const acsSpec = useMemo((): QuerySpec | undefined => {
    if (!registry) {
      return undefined;
    }
    const acsFields = registry.fields.filter((field) =>
      field.id.startsWith("acs."),
    );
    if (acsFields.length === 0) {
      return undefined;
    }
    // Strip restricted `where` predicates against the FULL registry BEFORE
    // narrowing to acs-only fields: specFromParts below only sees the acs-only
    // registry, so its internal strip would not recognize a restricted NON-acs
    // field (e.g. an untrusted `donor_name` predicate loaded via loadSpec into
    // datasetWhere["acs"]) and the oracle would survive on the acs query
    // (the acs sibling path).
    const acsWhere = hideRestricted
      ? (omitRestrictedWhere(
          datasetWhere["acs"] ?? emptyQueryGroup(),
          registry,
        ) ?? emptyQueryGroup())
      : (datasetWhere["acs"] ?? emptyQueryGroup());
    return specFromParts({
      registry: { ...registry, fields: acsFields },
      geography: { level, vintage },
      where: acsWhere,
      limit,
      hideRestricted,
    });
  }, [registry, level, vintage, datasetWhere, limit, hideRestricted]);

  const datasets = useMemo(() => {
    if (!spec) {
      return [];
    }
    const list = [{ id: "primary", title: "Workbench query", query: spec }];
    if (acsSpec) {
      list.push({ id: "acs", title: "ACS only", query: acsSpec });
    }
    return list;
  }, [spec, acsSpec]);

  const filters = useMemo((): DashboardFilter[] => {
    const next: DashboardFilter[] = [
      {
        id: "vintage",
        field: "geography.vintage",
        operator: "=",
        value: vintage,
      },
    ];
    if (placeGeoid) {
      next.push({
        id: "place",
        field: "geoid",
        operator: "=",
        value: placeGeoid,
      });
    }
    const amount = parseAmountInput(minAmount);
    if (amount.status === "ok") {
      next.push({
        id: "min-amount",
        field: "contributions.amount",
        operator: ">=",
        value: amount.value,
      });
    }
    return next;
  }, [vintage, placeGeoid, minAmount]);

  const applied = useMemo(
    () =>
      datasets.map((dataset) => {
        const result = applyDashboardFilters(dataset.query, filters);
        return { ...dataset, query: result.query, skipped: result.skipped };
      }),
    [datasets, filters],
  );

  const skipNotes = useMemo(() => {
    const notes = applied.flatMap((dataset) =>
      dataset.skipped.map(
        (filter) => `${dataset.title}: skipped ${filter.field}`,
      ),
    );
    if (parseAmountInput(minAmount).status === "invalid") {
      notes.push("Min contributions is not a valid number.");
    }
    return notes;
  }, [applied, minAmount]);

  const columnLabels = useMemo(
    () => columnLabelsFromRegistry(registry),
    [registry],
  );

  const omitCsvKeys = useMemo(
    () => restrictedExportKeys(registry, capabilities),
    [registry, capabilities],
  );

  // Bucketed-field soft-render keys (honoring suppression classes:
  // hide/bucket/soft-render) -- flat,
  // not per-dataset, matching this file's existing convention for
  // columnLabels/omitCsvKeys above (both panels share one set regardless of
  // which dataset they render). Joined through the PRIMARY spec's select,
  // same registry-join pattern restrictedResponseKeys already established.
  const softRenderKeys = useMemo(
    () => (spec ? softRenderResponseKeys(registry, spec.select) : []),
    [registry, spec],
  );

  const places = useMemo(() => {
    if (!features) {
      return [];
    }
    return features.features
      .map((feature) => ({
        geoid: String(feature.properties?.["geoid"] ?? ""),
        name: String(feature.properties?.["name"] ?? ""),
      }))
      .filter((place) => place.geoid !== "");
  }, [features]);

  useEffect(() => {
    if (
      placeGeoid !== "" &&
      !places.some((place) => place.geoid === placeGeoid)
    ) {
      setPlaceGeoid("");
    }
  }, [placeGeoid, places]);

  useEffect(() => {
    if (datasets.length === 0 || panels.length > 0) {
      return;
    }
    const hasAcs = datasets.some((dataset) => dataset.id === "acs");
    const seed: PanelSpec[] = [
      {
        id: "map",
        title: "Choropleth",
        kind: "map",
        datasetId: "primary",
        ...(hasAcs ? { overlayDatasetId: "acs" } : {}),
        mapView: { basemap: "osm" },
        layout: defaultLayoutForIndex("map", 0),
      },
      {
        id: "chart",
        title: "Bar",
        kind: "chart",
        datasetId: "primary",
        layout: defaultLayoutForIndex("chart", 1),
      },
      {
        id: "table",
        title: "Table",
        kind: "table",
        datasetId: hasAcs ? "acs" : "primary",
        layout: defaultLayoutForIndex("table", 2),
      },
    ];
    const withRose: PanelSpec[] = [
      ...seed,
      {
        id: "rose",
        title: "Rose",
        kind: "rose",
        datasetId: "primary",
        layout: nextLayout(seed, "rose"),
      },
    ];
    const withScatter: PanelSpec[] = [
      ...withRose,
      {
        id: "scatter",
        title: "Scatter",
        kind: "scatter",
        datasetId: "primary",
        layout: nextLayout(withRose, "scatter"),
      },
    ];
    setPanels([
      ...withScatter,
      {
        id: "line",
        title: "Line",
        kind: "line",
        datasetId: "primary",
        layout: nextLayout(withScatter, "line"),
      },
    ]);
  }, [datasets, panels.length]);

  useEffect(() => {
    if (
      !registryReady ||
      readyClientRef.current !== client ||
      applied.length === 0
    ) {
      return;
    }
    let cancelled = false;
    // Each dataset settles independently: a rejected response (e.g. refused
    // by the client's response validators) marks only its own dataset as
    // failed, and panels on its valid siblings keep their data. A rejection is
    // shown as soon as it happens, not after a slow sibling settles.
    let reportedRejection = false;
    void settleKeyed(
      applied.map(
        (dataset) => [dataset.id, () => client.query(dataset.query)] as const,
      ),
      {
        onRejected: (id, message) => {
          if (cancelled) {
            return;
          }
          setResponses((prev) => withoutKey(prev, id));
          setResponseErrors((prev) => ({ ...prev, [id]: message }));
          if (!reportedRejection) {
            reportedRejection = true;
            setError(message);
          }
        },
      },
    ).then(({ values, errors, firstError }) => {
      if (!cancelled) {
        setResponses(values);
        setResponseErrors(errors);
        setError(firstError);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [client, applied, registryReady]);

  useEffect(() => {
    if (!registryReady || readyClientRef.current !== client) {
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
  }, [client, geometryKind, level, vintage, registryReady]);

  const builderQuery = useMemo(
    () => toBuilderQuery(datasetWhere[queryDatasetId] ?? emptyQueryGroup()),
    [datasetWhere, queryDatasetId],
  );
  const builderFields = useMemo(() => toBuilderFields(fields), [fields]);

  const dashboardJson = useMemo(() => {
    const relations = panels.flatMap((panel) =>
      panel.overlayDatasetId && panel.overlayDatasetId !== panel.datasetId
        ? [
            {
              leftDatasetId: panel.datasetId,
              rightDatasetId: panel.overlayDatasetId,
              on: "geoid" as const,
            },
          ]
        : [],
    );
    return dashboardSnapshot({
      datasets,
      panels,
      filters,
      ...(relations.length > 0 ? { relations } : {}),
    });
  }, [datasets, panels, filters]);

  function patchPanel(id: string, patch: Partial<PanelSpec>): void {
    setPanels((current) =>
      current.map((panel) =>
        panel.id === id ? { ...panel, ...patch } : panel,
      ),
    );
  }

  function clearOverlay(id: string): void {
    setPanels((current) =>
      current.map((panel) => {
        if (panel.id !== id) {
          return panel;
        }
        const { overlayDatasetId: _removed, ...rest } = panel;
        void _removed;
        return rest;
      }),
    );
  }

  function addPanel(kind: PanelKind): void {
    setPanels((current) => {
      const id = `${kind}-${current.length + 1}`;
      return [
        ...current,
        {
          id,
          title: kind,
          kind,
          datasetId: "primary",
          ...(kind === "map" ? { mapView: { basemap: "osm" as const } } : {}),
          layout: nextLayout(current, kind),
        },
      ];
    });
  }

  function loadSpec(text: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      setError("Spec is not valid JSON.");
      return;
    }
    const dashboard = dashboardFromUnknown(parsed);
    if (!dashboard) {
      setError("Spec is missing datasets or panels.");
      return;
    }
    const first = dashboard.datasets[0];
    if (first) {
      setLevel(first.query.geography.level);
      setVintage(first.query.geography.vintage);
      if (first.query.limit !== undefined) {
        setLimit(first.query.limit);
      }
    }
    const nextWhere: Record<string, QueryGroup> = {
      primary: emptyQueryGroup(),
      acs: emptyQueryGroup(),
    };
    for (const dataset of dashboard.datasets) {
      nextWhere[dataset.id] = dataset.query.where ?? emptyQueryGroup();
    }
    setDatasetWhere(nextWhere);
    let nextPlace = "";
    let nextAmount = "";
    for (const filter of dashboard.filters ?? []) {
      if (filter.field === "geography.vintage") {
        setVintage(String(filter.value));
      }
      if (filter.field === "geoid") {
        nextPlace = String(filter.value);
      }
      if (filter.field === "contributions.amount") {
        nextAmount = String(filter.value);
      }
    }
    setPlaceGeoid(nextPlace);
    setMinAmount(nextAmount);
    setPanels([...dashboard.panels]);
    setError(undefined);
  }

  useEffect(() => {
    if (!registryReady || !initialSpec || appliedInitial.current) {
      return;
    }
    appliedInitial.current = true;
    loadSpec(JSON.stringify(initialSpec));
  }, [registryReady, initialSpec]);

  useEffect(() => {
    if (panels.length === 0) {
      return;
    }
    onSpecChange?.(dashboardJson);
  }, [dashboardJson, onSpecChange, panels.length]);

  function onWhere(datasetId: string, group: QueryGroup): void {
    setDatasetWhere((current) => {
      const previous = current[datasetId] ?? emptyQueryGroup();
      if (sameGroup(previous, group)) {
        return current;
      }
      return { ...current, [datasetId]: group };
    });
  }

  return (
    <section>
      <DashboardFilterBar
        level={level}
        levels={levels}
        onLevel={setLevel}
        vintage={vintage}
        vintages={vintages}
        onVintage={setVintage}
        geometryKind={geometryKind}
        geometryKinds={geometryKinds}
        onGeometryKind={setGeometryKind}
        limit={limit}
        onLimit={setLimit}
        placeGeoid={placeGeoid}
        places={places}
        onPlace={setPlaceGeoid}
        minAmount={minAmount}
        onMinAmount={setMinAmount}
        skipNotes={skipNotes}
      />
      <DatasetQueryEditor
        datasets={datasets}
        queryDatasetId={queryDatasetId}
        onQueryDatasetId={setQueryDatasetId}
        editQuery={editQuery}
        onEditQuery={() => setEditQuery(true)}
        builderFields={builderFields}
        builderQuery={builderQuery}
        onWhere={onWhere}
      />
      {error ? <p role="alert">{error}</p> : null}
      <DashboardCanvas
        panels={panels}
        datasets={datasets}
        responses={responses}
        responseErrors={responseErrors}
        features={features}
        projectionCode={projectionCode}
        selectedGeoid={selectedGeoid}
        onSelect={setSelectedGeoid}
        onPatch={patchPanel}
        onClearOverlay={clearOverlay}
        onRemove={(id) =>
          setPanels((current) => current.filter((panel) => panel.id !== id))
        }
        onAdd={addPanel}
        columnLabels={columnLabels}
        omitCsvKeys={omitCsvKeys}
        exportFormats={capabilities?.export.formats}
        softRenderKeys={softRenderKeys}
      />
      <details className="spec">
        <summary>Dashboard spec</summary>
        <p>
          <button
            type="button"
            onClick={() => {
              const text = JSON.stringify(dashboardJson, null, 2);
              setSpecDraft(text);
              void navigator.clipboard.writeText(text);
            }}
          >
            Copy spec
          </button>
          <button
            type="button"
            onClick={() => {
              loadSpec(
                specDraft === "" ? JSON.stringify(dashboardJson) : specDraft,
              );
            }}
          >
            Load spec
          </button>
        </p>
        <textarea
          rows={16}
          value={
            specDraft === ""
              ? JSON.stringify(dashboardJson, null, 2)
              : specDraft
          }
          onChange={(event) => setSpecDraft(event.target.value)}
        />
      </details>
    </section>
  );
}
