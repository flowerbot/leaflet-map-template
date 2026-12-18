const mapConfig = window.MAP_CONFIG.map;

const map = L.map("map", {
  maxZoom: mapConfig.maxZoom,
}).setView(mapConfig.defaultCentre, mapConfig.defaultZoom);

document.getElementById("map").classList.add("basemap-" + mapConfig.basemap);

// OpenStreetMap basemap
if (mapConfig.basemap === "osm") {
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: mapConfig.maxZoom,
  }).addTo(map);
}

//Esri basemap
if (mapConfig.basemap === "esri") {
  map.attributionControl.addAttribution(
    "Map data © OpenStreetMap contributors, Microsoft, " +
      "Esri Community Maps contributors | Map layer by Esri",
  );
  // Pane for Esri reference labels
  map.createPane("esriLabels");
  map.getPane("esriLabels").style.zIndex = 650;
  map.getPane("esriLabels").style.pointerEvents = "none";

  // Esri Light Gray Canvas Reference

  const esriReferenceStyleUrl =
    "https://www.arcgis.com/sharing/rest/content/items/94438110dfa2476cbeec545336125a61/resources/styles/root.json";

  fetch(esriReferenceStyleUrl)
    .then((response) => {
      if (!response.ok) {
        throw new Error(
          "Failed to load Esri reference style: " + response.status,
        );
      }
      return response.json();
    })
    .then((style) => {
      // Supply absolute vector tile URLs
      for (const source of Object.values(style.sources || {})) {
        if (source.type === "vector") {
          delete source.url;

          source.tiles = [
            "https://basemaps.arcgis.com/arcgis/rest/services/OpenBasemap_v2/VectorTileServer/tile/{z}/{y}/{x}.pbf",
          ];

          source.scheme = "xyz";
        }
      }

      // Add labels above the layers
      const esriReference = L.maplibreGL({
        style: style,
        pane: "esriLabels",
        interactive: false,
      });

      esriReference.addTo(map);
    })
    .catch((error) => {
      console.error("Esri reference layer error:", error);
    });
} // End Esri reference

const LEGEND_COLLAPSE_STORAGE_KEY = "leaflet-map-template:legend-collapse:v1";

function loadLegendCollapseState() {
  const defaultState = { overallCollapsed: null, layers: {} };
  let savedState;

  try {
    savedState = window.localStorage.getItem(LEGEND_COLLAPSE_STORAGE_KEY);
  } catch (error) {
    console.warn("Could not read saved legend state from localStorage:", error);
    return defaultState;
  }

  if (savedState === null) {
    return defaultState;
  }

  let parsedState;

  try {
    parsedState = JSON.parse(savedState);
  } catch (error) {
    console.warn("Saved legend state is not valid JSON:", error);
    return defaultState;
  }

  if (
    parsedState === null ||
    typeof parsedState !== "object" ||
    Array.isArray(parsedState)
  ) {
    console.warn("Saved legend state has an invalid format.");
    return defaultState;
  }

  const layers = parsedState.layers;

  return {
    overallCollapsed:
      typeof parsedState.overallCollapsed === "boolean"
        ? parsedState.overallCollapsed
        : null,
    layers:
      layers !== null && typeof layers === "object" && !Array.isArray(layers)
        ? layers
        : {},
  };
}

function saveLegendCollapseState(state) {
  const serializedState = JSON.stringify(state);

  try {
    window.localStorage.setItem(LEGEND_COLLAPSE_STORAGE_KEY, serializedState);
  } catch (error) {
    console.warn("Could not save legend state to localStorage:", error);
  }
}

function createLayerStyle(styleConfig = {}, categories = new Map()) {
  const { mode = "simple", ...options } = styleConfig;

  if (mode === "categorical") {
    const {
      field,
      catalogue,
      valueField,
      colourField,
      sortField,
      defaultColour = "#808080",
      unclassifiedColour = "#E8DDB5",
      weight = 4,
      opacity = 1,
    } = options;

    return function (feature) {
      const category = String(feature.properties?.[field] ?? "").trim();

      const unclassified = !category || category === "Unclassified";

      const colour = unclassified
        ? unclassifiedColour
        : categories.get(category) || defaultColour;

      return {
        color: colour,
        weight: unclassified ? 2 : weight,
        opacity: opacity,
      };
    };
  }

  // Simple styling
  if (mode === "simple") {
    return options;
  }

  console.warn("Unsupported styling mode:", mode);
  return {};
}

async function loadCategoryColours(styleConfig) {
  const response = await fetch(styleConfig.catalogue, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      "Could not load classification catalogue: " + styleConfig.catalogue,
    );
  }

  const records = await response.json();

  const categories = new Map();

  records.forEach((record) => {
    const value = String(record[styleConfig.valueField] ?? "").trim();

    const colour = String(record[styleConfig.colourField] ?? "").trim();

    if (value && colour) {
      categories.set(value, colour);
    }
  });

  return categories;
}

async function loadClassification(classificationConfig) {
  if (!classificationConfig?.catalogue) {
    return {
      records: [],
      categories: new Map(),
      definitions: new Map(),
    };
  }

  const response = await fetch(classificationConfig.catalogue, {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(
      "Could not load classification catalogue: " +
        classificationConfig.catalogue,
    );
  }

  const records = await response.json();

  const categories = new Map();
  const definitions = new Map();

  const {
    valueField,
    colourField,
    sortField,
    groupField,
    guidancePageField,
    guidanceTextField,
  } = classificationConfig;

  records.forEach((record) => {
    const value = String(record[valueField] ?? "").trim();

    if (!value) return;

    const colour = String(record[colourField] ?? "#808080").trim();

    categories.set(value, colour);

    definitions.set(value, {
      name: value,

      environment: groupField
        ? String(record[groupField] ?? "Other").trim()
        : "Other",

      colour: colour,

      sortOrder: sortField ? Number(record[sortField]) : 0,

      guidancePage: guidancePageField ? Number(record[guidancePageField]) : NaN,

      guidance: guidanceTextField
        ? String(record[guidanceTextField] ?? "").trim()
        : "",
    });
  });

  return {
    records,
    categories,
    definitions,
  };
}

// Cache dropdown catalogues to avoid repeated requests
const dropdownCatalogueCache = new Map();

// Store layer configurations for feedback dropdowns
const feedbackLayerConfigs = new Map();

async function getDropdownOptions(fieldConfig, layerConfig = null) {
  const source = fieldConfig.source;

  // ------------------------------------
  // Static options
  // ------------------------------------

  if (source === "static") {
    return (fieldConfig.options || []).map((option) => {
      if (typeof option === "string") {
        return {
          value: option,
          label: option,
        };
      }

      return {
        value: String(option.value ?? ""),
        label: String(option.label ?? option.value ?? ""),
      };
    });
  }

  // ------------------------------------
  // Classification or JSON options
  // ------------------------------------

  let catalogue;
  let valueField;
  let labelField;
  let sortField;

  if (source === "classification") {
    // Use the selected layer's classification,
    // or the designated default classification.

    const classification =
      layerConfig?.classification ||
      [...feedbackLayerConfigs.values()].find(
        (config) => config.classification?.feedbackOptions,
      )?.classification;

    if (!classification?.catalogue) {
      console.warn("No classification catalogue configured");
      return [];
    }

    catalogue = classification.catalogue;
    valueField = classification.valueField;
    labelField = classification.labelField || classification.valueField;
    sortField = classification.sortField;
  } else if (source === "json") {
    catalogue = fieldConfig.catalogue;
    valueField = fieldConfig.valueField;
    labelField = fieldConfig.labelField || fieldConfig.valueField;
    sortField = fieldConfig.sortField;
  } else {
    console.warn("Unsupported dropdown source:", source);
    return [];
  }

  if (!catalogue || !valueField) {
    console.warn("Incomplete dropdown configuration:", fieldConfig);
    return [];
  }

  // ------------------------------------
  // Load catalogue
  // ------------------------------------

  if (!dropdownCatalogueCache.has(catalogue)) {
    const request = fetch(catalogue, {
      cache: "no-store",
    }).then((response) => {
      if (!response.ok) {
        throw new Error("Could not load dropdown catalogue: " + catalogue);
      }

      return response.json();
    });

    dropdownCatalogueCache.set(catalogue, request);
  }

  let records;

  try {
    records = await dropdownCatalogueCache.get(catalogue);
  } catch (error) {
    dropdownCatalogueCache.delete(catalogue);
    throw error;
  }

  if (!Array.isArray(records)) {
    throw new Error("Dropdown catalogue must contain an array: " + catalogue);
  }

  // ------------------------------------
  // Sort catalogue
  // ------------------------------------

  const sortedRecords = [...records];

  if (sortField) {
    sortedRecords.sort((a, b) => Number(a[sortField]) - Number(b[sortField]));
  }

  // ------------------------------------
  // Convert records into dropdown options
  // ------------------------------------

  return sortedRecords
    .map((record) => ({
      value: String(record[valueField] ?? "").trim(),
      label: String(record[labelField] ?? "").trim(),
    }))
    .filter((option) => option.value !== "");
}

let dropdownRequestId = 0;

async function configureFeedbackSelects(layerConfig = null) {
  const requestId = ++dropdownRequestId;

  const fields = window.MAP_CONFIG.feedback?.form?.fields || [];

  for (const fieldConfig of fields) {
    if (fieldConfig.type !== "select") {
      continue;
    }

    // Find the dynamically generated dropdown
    const select = feedbackForm.querySelector(
      `[name="${CSS.escape(fieldConfig.id)}"]`,
    );

    if (!select) continue;

    select.disabled = true;

    select.replaceChildren(new Option("Loading options...", ""));

    try {
      const options = await getDropdownOptions(fieldConfig, layerConfig);

      // Ignore outdated requests
      if (requestId !== dropdownRequestId) return;

      select.replaceChildren();

      select.appendChild(
        new Option(fieldConfig.placeholder || "No selection", ""),
      );

      options.forEach((option) => {
        select.appendChild(new Option(option.label, option.value));
      });

      select.disabled = false;
    } catch (error) {
      if (requestId !== dropdownRequestId) return;

      console.error("Error loading dropdown:", fieldConfig.id, error);

      select.replaceChildren(new Option("Options unavailable", ""));

      select.disabled = true;
    }
  }
}

function createLayerFilter(layerConfig) {
  const exclude = layerConfig.exclude;

  console.log("Layer filter:", layerConfig.id, "Exclude:", exclude);

  if (!exclude) {
    return () => true;
  }

  const excludedValues = new Set(
    (exclude.values || []).map((value) => String(value).trim().toLowerCase()),
  );

  return function (feature) {
    const value = String(feature.properties?.[exclude.field] ?? "")
      .trim()
      .toLowerCase();

    return !excludedValues.has(value);
  };
}

function indexSearchableFeature(feature, layer, layerConfig) {
  const fields = layerConfig.search?.fields || [];

  if (!fields.length) return;

  const properties = feature.properties || {};

  const values = fields.map((field) => String(properties[field] ?? "").trim());

  // Ignore features without searchable values
  if (!values.some((value) => value !== "")) {
    return;
  }

  searchableFeatures.push({
    layerId: layerConfig.id,
    layerName: layerConfig.name,
    classificationField: layerConfig.classification?.field,
    classificationDisplay:
      layerConfig.search?.classificationDisplay || "tooltip",
    layer: layer,
    properties: properties,
    fields: fields,
    values: values,
    searchText: values.join(" ").toLowerCase(),
  });
}

function configureFeaturePopup(feature, layer, layerConfig) {
  const fields = layerConfig.popup || [];

  if (!fields.length) return;

  const properties = feature.properties || {};
  const popup = document.createElement("div");

  fields.forEach((fieldConfig) => {
    // Support both simple field names and labelled fields
    const field =
      typeof fieldConfig === "string" ? fieldConfig : fieldConfig.field;

    const label =
      typeof fieldConfig === "string"
        ? fieldConfig
        : fieldConfig.label || field;

    if (!field) return;

    const value = properties[field];

    if (value === undefined || value === null || value === "") {
      return;
    }

    const row = document.createElement("div");
    const heading = document.createElement("strong");

    heading.textContent = label + ": ";

    row.appendChild(heading);
    row.appendChild(document.createTextNode(String(value)));

    popup.appendChild(row);
  });

  if (popup.hasChildNodes()) {
    layer.bindPopup(popup);
  }
}

function configureFeatureInteractions(feature, layer, layerConfig) {
  const interactions = layerConfig.interactions || {};
  const properties = feature.properties || {};

  // Highlight the corresponding legend entry
  if (interactions.highlightLegend) {
    layer.on("mouseover", function () {
      const classificationField = layerConfig.classification?.field;

      if (!classificationField) return;

      const category = String(properties[classificationField] ?? "").trim();

      highlightLegendCategory(layerConfig.id, category);
    });

    layer.on("mouseout", function () {
      highlightLegendCategory(null, null);
    });
  }

  if (
    interactions.clickAction === "feedback" &&
    layerConfig.feedback?.enabled
  ) {
    layer.on("click", function (e) {
      L.DomEvent.stopPropagation(e);

      openFeedbackForm(e.latlng, properties, layerConfig.feedback, layerConfig);
    });
  }
}

function createLayerLegend(layerConfig, catalogueRecords = []) {
  const legendConfig = layerConfig.legend;

  if (!legendConfig?.enabled) {
    return null;
  }

  const container = document.createElement("div");
  container.className = "generic-legend-section";

  // Layer heading
  const title = document.createElement("h4");
  title.textContent = legendConfig.title || layerConfig.name;

  container.appendChild(title);

  // Container for this layer's legend contents
  const layerContent = document.createElement("div");
  layerContent.className = "legend-layer-content";

  container.appendChild(layerContent);

  // Optional collapsible layer title
  if (legendConfig.collapsibleTitle === true) {
    title.classList.add("legend-collapsible-heading");
    title.setAttribute("role", "button");
    title.setAttribute("tabindex", "0");

    const rememberState = legendConfig.rememberState === true;
    const savedLayerState = rememberState
      ? loadLegendCollapseState().layers[layerConfig.id]
      : null;
    const initiallyCollapsed =
      typeof savedLayerState?.titleCollapsed === "boolean"
        ? savedLayerState.titleCollapsed
        : false;

    layerContent.hidden = initiallyCollapsed;
    title.setAttribute("aria-expanded", String(!initiallyCollapsed));
    title.classList.toggle("is-collapsed", initiallyCollapsed);

    const toggleLayer = () => {
      const collapsed = !layerContent.hidden;

      layerContent.hidden = collapsed;
      title.setAttribute("aria-expanded", String(!collapsed));
      title.classList.toggle("is-collapsed", collapsed);

      if (rememberState) {
        const state = loadLegendCollapseState();
        const existingLayerState = state.layers[layerConfig.id];

        state.layers[layerConfig.id] = {
          ...(existingLayerState &&
          typeof existingLayerState === "object" &&
          !Array.isArray(existingLayerState)
            ? existingLayerState
            : {}),
          titleCollapsed: collapsed,
        };

        saveLegendCollapseState(state);
      }
    };

    title.addEventListener("click", toggleLayer);

    title.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleLayer();
      }
    });
  }

  // ------------------------------------
  // Simple legend
  // ------------------------------------

  if (legendConfig.mode === "simple") {
    const item = document.createElement("div");
    item.className = "legend-item";

    const symbol = document.createElement("span");
    symbol.className = "legend-line";

    symbol.style.borderTopColor = layerConfig.style?.color || "#808080";

    symbol.style.borderTopWidth = (layerConfig.style?.weight || 2) + "px";

    const label = document.createElement("span");
    label.textContent = legendConfig.label || layerConfig.name;

    item.appendChild(symbol);
    item.appendChild(label);
    layerContent.appendChild(item);

    return container;
  }

  // ------------------------------------
  // Categorical legend
  // ------------------------------------

  if (legendConfig.mode === "categorical") {
    const {
      groupField,
      labelField,
      colourField,
      sortField,
      guidanceDocument,
      guidancePageField,
      guidanceTextField,
    } = legendConfig;

    // Sort records without modifying the original catalogue
    const records = [...catalogueRecords];

    if (sortField) {
      records.sort((a, b) => Number(a[sortField]) - Number(b[sortField]));
    }

    let previousGroup = null;
    let currentGroupContent = null;

    records.forEach((record) => {
      const group = groupField ? String(record[groupField] ?? "Other") : null;

      // Add group heading when group changes
      if (groupField && group !== previousGroup) {
        const heading = document.createElement("div");
        heading.className = "legend-environment";
        heading.textContent = group;

        layerContent.appendChild(heading);

        // Container for this group's categories
        currentGroupContent = document.createElement("div");
        currentGroupContent.className = "legend-group-content";

        layerContent.appendChild(currentGroupContent);

        // Optional collapsible group heading
        if (legendConfig.collapsibleGroups === true) {
          heading.classList.add("legend-collapsible-group");
          heading.setAttribute("role", "button");
          heading.setAttribute("tabindex", "0");

          const rememberState = legendConfig.rememberState === true;
          const savedLayerState = rememberState
            ? loadLegendCollapseState().layers[layerConfig.id]
            : null;
          const savedGroups = savedLayerState?.groups;
          const initiallyCollapsed =
            savedGroups &&
            typeof savedGroups === "object" &&
            !Array.isArray(savedGroups) &&
            typeof savedGroups[group] === "boolean"
              ? savedGroups[group]
              : false;

          const groupContent = currentGroupContent;
          groupContent.hidden = initiallyCollapsed;
          heading.setAttribute("aria-expanded", String(!initiallyCollapsed));
          heading.classList.toggle("is-collapsed", initiallyCollapsed);

          const toggleGroup = () => {
            const collapsed = !groupContent.hidden;

            groupContent.hidden = collapsed;
            heading.setAttribute("aria-expanded", String(!collapsed));
            heading.classList.toggle("is-collapsed", collapsed);

            if (rememberState) {
              const state = loadLegendCollapseState();
              const existingLayerState = state.layers[layerConfig.id];
              const layerState =
                existingLayerState &&
                typeof existingLayerState === "object" &&
                !Array.isArray(existingLayerState)
                  ? existingLayerState
                  : {};
              const existingGroups = layerState.groups;
              const groups =
                existingGroups &&
                typeof existingGroups === "object" &&
                !Array.isArray(existingGroups)
                  ? existingGroups
                  : {};

              state.layers[layerConfig.id] = {
                ...layerState,
                groups: {
                  ...groups,
                  [group]: collapsed,
                },
              };

              saveLegendCollapseState(state);
            }
          };

          heading.addEventListener("click", toggleGroup);

          heading.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              toggleGroup();
            }
          });
        }

        previousGroup = group;
      }

      const item = document.createElement("div");
      item.className = "legend-item";

      const symbol = document.createElement("span");
      symbol.className = "legend-line";

      // Register category for hover highlighting
      const categoryName = String(record[labelField] ?? "").trim();

      if (categoryName) {
        const legendKey = JSON.stringify([layerConfig.id, categoryName]);

        legendItems.set(legendKey, item);
      }

      symbol.style.borderTopColor = record[colourField] || "#808080";

      const labelText = String(record[labelField] ?? "").trim();

      const page = guidancePageField ? Number(record[guidancePageField]) : NaN;

      const hasGuidance =
        Number.isInteger(page) && page > 0 && !!guidanceDocument;

      const label = document.createElement(hasGuidance ? "a" : "span");

      label.textContent = labelText;
      label.classList.add("legend-category-label");

      // Optional guidance links
      if (hasGuidance) {
        label.href = encodeURI(guidanceDocument) + "#page=" + page;
        label.target = "_blank";
        label.rel = "noopener noreferrer";
        label.classList.add("legend-guidance-link");
      }

      if (guidanceTextField) {
        label.title = String(record[guidanceTextField] ?? "");
      }

      item.appendChild(symbol);
      item.appendChild(label);

      if (currentGroupContent) {
        currentGroupContent.appendChild(item);
      } else {
        layerContent.appendChild(item);
      }
    });

    return container;
  }

  return container;
}

const genericLegend = L.control({
  position: window.MAP_CONFIG.legend.position,
});

genericLegend.onAdd = function () {
  const div = L.DomUtil.create("div", "generic-map-legend");

  L.DomEvent.disableClickPropagation(div);
  L.DomEvent.disableScrollPropagation(div);

  return div;
};

const mapLayers = new Map();

async function loadAdditionalLayers() {
  // Load layer configuration
  const response = await fetch("layers.json", {
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Could not load layers.json");
  }

  const config = await response.json();

  const legendSections = [];

  // Clear previous legend references before rebuilding
  legendItems.clear();

  // Keep track of the default layer for initial map extent
  let initialExtentLayer = null;

  // Keep track of the layer configured to appear in front
  let foregroundLayer = null;

  // Process every configured layer
  for (const layerConfig of config.layers) {
    console.log("Loading layer:", layerConfig.name);

    // Register layer configuration for feedback dropdowns
    feedbackLayerConfigs.set(layerConfig.id, layerConfig);

    let categories = new Map();

    let catalogueRecords = [];

    // ------------------------------------
    // Load classification catalogue
    // ------------------------------------

    if (layerConfig.classification?.catalogue) {
      const classification = await loadClassification(
        layerConfig.classification,
      );

      catalogueRecords = classification.records;
      categories = classification.categories;
    } else if (layerConfig.style?.mode === "categorical") {
      // Support categorical styling without a classification definition
      categories = await loadCategoryColours(layerConfig.style);
    }

    // ------------------------------------
    // Load GeoJSON
    // ------------------------------------

    const geoResponse = await fetch(layerConfig.source, {
      cache: "no-store",
    });

    if (!geoResponse.ok) {
      console.error("Could not load layer:", layerConfig.name);
      continue;
    }

    const geojson = await geoResponse.json();

    // ------------------------------------
    // Create the configured layer
    // ------------------------------------

    const layer = L.geoJSON(geojson, {
      filter: createLayerFilter(layerConfig),

      style: createLayerStyle(layerConfig.style, categories),

      onEachFeature: function (feature, layer) {
        // Configure popup from layers.json
        configureFeaturePopup(feature, layer, layerConfig);

        // Index configured search attributes
        indexSearchableFeature(feature, layer, layerConfig);

        // Configure feature interactions
        configureFeatureInteractions(feature, layer, layerConfig);
      },
    });

    // Register layer for visibility controls
    mapLayers.set(layerConfig.id, layer);

    // Apply initial visibility
    if (layerConfig.visible) {
      layer.addTo(map);
    }

    // Remember configured initial extent and foreground layers
    if (layerConfig.initialExtent) {
      initialExtentLayer = layer;
    }

    if (layerConfig.bringToFront) {
      foregroundLayer = layer;
    }

    const legendSection = createLayerLegend(layerConfig, catalogueRecords);

    if (legendSection) {
      legendSections.push(legendSection);
    }

    console.log("Loaded layer:", layerConfig.name);
  }

  // ------------------------------------
  // Finalise map
  // ------------------------------------

  // Bring the configured foreground layer above other layers
  if (foregroundLayer && map.hasLayer(foregroundLayer)) {
    foregroundLayer.bringToFront();
  }

  // Zoom to the configured initial extent layer
  if (initialExtentLayer && initialExtentLayer.getBounds().isValid()) {
    map.fitBounds(initialExtentLayer.getBounds());
  }

  genericLegend.addTo(map);

  const legendContainer = genericLegend.getContainer();

  // Container for all legend contents
  const legendContent = document.createElement("div");
  legendContent.className = "legend-content";

  legendContent.replaceChildren(...legendSections);

  // Create a separate legend drag handle
  const legendDragHandle = document.createElement("div");

  legendDragHandle.className = "legend-drag-handle";
  legendDragHandle.textContent = "⋮⋮";
  legendDragHandle.title = "Drag to move legend";
  legendDragHandle.setAttribute("aria-label", "Drag to move legend");

  // Create collapse/expand button
  const legendToggle = document.createElement("button");

  legendToggle.type = "button";
  legendToggle.className = "legend-toggle";

  // Determine initial state
  const legendConfig = window.MAP_CONFIG.legend || {};

  const collapseBelow = legendConfig.collapseBelow ?? 900;
  const savedLegendState = loadLegendCollapseState();

  let legendCollapsed =
    legendConfig.collapsible === true &&
    (typeof savedLegendState.overallCollapsed === "boolean"
      ? savedLegendState.overallCollapsed
      : window.innerWidth <= collapseBelow);

  // Update the legend appearance
  function updateLegendCollapse() {
    legendContainer.classList.toggle("legend-collapsed", legendCollapsed);

    legendToggle.textContent = legendCollapsed ? "+" : "−";

    legendToggle.title = legendCollapsed ? "Expand legend" : "Collapse legend";

    legendToggle.setAttribute("aria-label", legendToggle.title);

    legendToggle.setAttribute("aria-expanded", String(!legendCollapsed));

    legendContent.hidden = legendCollapsed;
  }

  // Toggle on click
  legendToggle.addEventListener("click", function (e) {
    L.DomEvent.stop(e);

    legendCollapsed = !legendCollapsed;
    updateLegendCollapse();

    const state = loadLegendCollapseState();
    state.overallCollapsed = legendCollapsed;
    saveLegendCollapseState(state);
  });

  // Assemble legend
  // Compact legend toolbar
  const legendToolbar = document.createElement("div");
  legendToolbar.className = "legend-toolbar";

  const legendToolbarLabel = document.createElement("span");
  legendToolbarLabel.className = "legend-toolbar-label";
  legendToolbarLabel.textContent = "Legend";

  legendDragHandle.textContent = "⠿";
  legendDragHandle.title = "Drag legend";

  legendToolbar.appendChild(legendToolbarLabel);
  legendToolbar.appendChild(legendDragHandle);

  if (legendConfig.collapsible === true) {
    legendToolbar.appendChild(legendToggle);
  }

  const legendRestoreDefaults = document.createElement("button");
  legendRestoreDefaults.type = "button";
  legendRestoreDefaults.className = "legend-toggle";
  legendRestoreDefaults.textContent = "↺";
  legendRestoreDefaults.title = "Restore default legend layout";
  legendRestoreDefaults.setAttribute(
    "aria-label",
    "Restore default legend layout",
  );

  legendRestoreDefaults.addEventListener("click", function (e) {
    L.DomEvent.stop(e);

    try {
      window.localStorage.removeItem(LEGEND_COLLAPSE_STORAGE_KEY);
    } catch (error) {
      console.warn(
        "Could not clear saved legend state from localStorage:",
        error,
      );
    }

    legendCollapsed = false;
    updateLegendCollapse();

    legendContainer
      .querySelectorAll(".legend-layer-content, .legend-group-content")
      .forEach((content) => {
        content.hidden = false;
      });

    legendContainer
      .querySelectorAll(
        ".legend-collapsible-heading, .legend-collapsible-group",
      )
      .forEach((heading) => {
        heading.classList.remove("is-collapsed");
        heading.setAttribute("aria-expanded", "true");
      });
  });

  legendToolbar.appendChild(legendRestoreDefaults);

  legendContainer.appendChild(legendToolbar);
  legendContainer.appendChild(legendContent);

  updateLegendCollapse();

  // Drag the legend without changing its Leaflet control position

  let legendDrag = null;
  let legendOffsetX = 0;
  let legendOffsetY = 0;

  legendDragHandle.addEventListener("pointerdown", function (e) {
    if (e.button !== 0) return;

    legendDrag = {
      startX: e.clientX,
      startY: e.clientY,
      offsetX: legendOffsetX,
      offsetY: legendOffsetY,
    };

    legendDragHandle.setPointerCapture(e.pointerId);

    L.DomEvent.stop(e);
  });

  legendDragHandle.addEventListener("pointermove", function (e) {
    if (!legendDrag) return;

    const dx = e.clientX - legendDrag.startX;
    const dy = e.clientY - legendDrag.startY;

    // Calculate the requested movement
    let moveX = dx;
    let moveY = dy;

    // Keep the legend inside the visible browser area
    const rect = legendContainer.getBoundingClientRect();

    moveX = Math.max(
      -rect.left,
      Math.min(moveX, window.innerWidth - rect.right),
    );

    moveY = Math.max(
      -rect.top,
      Math.min(moveY, window.innerHeight - rect.bottom),
    );

    legendOffsetX += moveX;
    legendOffsetY += moveY;

    legendContainer.style.transform = `translate(${legendOffsetX}px, ${legendOffsetY}px)`;

    // Update the starting position for the next movement
    legendDrag.startX = e.clientX;
    legendDrag.startY = e.clientY;
  });

  function stopLegendDrag() {
    legendDrag = null;
  }

  legendDragHandle.addEventListener("pointerup", stopLegendDrag);
  legendDragHandle.addEventListener("pointercancel", stopLegendDrag);

  // Create visibility controls for configured GeoJSON layers
  const visibilityControls = document.createElement("div");
  visibilityControls.className = "legend-layer-controls";

  config.layers.forEach((layerConfig) => {
    if (!layerConfig.showInLayerControl) return;

    const layer = mapLayers.get(layerConfig.id);

    if (!layer) return;

    const row = document.createElement("label");
    row.className = "legend-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = map.hasLayer(layer);

    const label = document.createElement("span");
    label.textContent = layerConfig.name;

    checkbox.addEventListener("change", function () {
      if (this.checked) {
        map.addLayer(layer);
      } else {
        map.removeLayer(layer);
      }
    });

    row.append(checkbox, label);
    visibilityControls.appendChild(row);
  });

  if (visibilityControls.hasChildNodes()) {
    //legendContainer.appendChild(visibilityControls);
    legendContent.appendChild(visibilityControls);
  }

  // Feedback visibility control
  const feedbackToggle = document.createElement("label");
  feedbackToggle.className = "legend-item";

  const feedbackCheckbox = document.createElement("input");
  feedbackCheckbox.type = "checkbox";
  feedbackCheckbox.checked = map.hasLayer(feedbackLayer);

  const feedbackSymbol = document.createElement("span");
  feedbackSymbol.style.cssText = `
    display: inline-block;
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #FF00FF;
    border: 2px solid #222222;
    box-sizing: border-box;
`;

  const feedbackLabel = document.createElement("span");
  feedbackLabel.textContent = "Feedback";

  feedbackCheckbox.addEventListener("change", function () {
    if (this.checked) {
      map.addLayer(feedbackLayer);
    } else {
      map.removeLayer(feedbackLayer);
    }
  });

  feedbackToggle.append(feedbackCheckbox, feedbackSymbol, feedbackLabel);

  //legendContainer.appendChild(feedbackToggle);
  legendContent.appendChild(feedbackToggle);

  console.log("All configured layers processed");
}

// Pane for feedback markers, above classification layers
map.createPane("feedbackPane");
map.getPane("feedbackPane").style.zIndex = 625;

// Clustered feedback markers
const feedbackLayer = L.markerClusterGroup({
  showCoverageOnHover: false,
  zoomToBoundsOnClick: true,
  spiderfyOnMaxZoom: true,
  maxClusterRadius: 40,

  iconCreateFunction: function (cluster) {
    const count = cluster.getChildCount();

    return L.divIcon({
      html: `<div class="feedback-cluster-inner">${count}</div>`,
      className: "feedback-cluster",
      iconSize: [40, 40],
      iconAnchor: [20, 20],
    });
  },
}).addTo(map);

if (mapConfig.basemap === "esri") {
  // Esri Light Gray Canvas basemap

  const esriStyleUrl =
    "https://www.arcgis.com/sharing/rest/content/items/644f419d16d04b599ac3dc155f1ae9e2/resources/styles/root.json";

  const esriTileServer =
    "https://basemaps.arcgis.com/arcgis/rest/services/OpenBasemap_v2/VectorTileServer";

  fetch(esriStyleUrl)
    .then((response) => {
      if (!response.ok) {
        throw new Error("Failed to load Esri style: " + response.status);
      }
      return response.json();
    })
    .then((style) => {
      // Correct the vector tile source URLs
      for (const source of Object.values(style.sources || {})) {
        if (source.type === "vector") {
          // Remove the TileJSON reference, if present
          delete source.url;

          // Supply the absolute tile URL directly
          source.tiles = [esriTileServer + "/tile/{z}/{y}/{x}.pbf"];

          source.scheme = "xyz";
        }
      }

      const esriBase = L.maplibreGL({
        style: style,
        attribution:
          "Map data © OpenStreetMap contributors, Microsoft, Esri Community Maps contributors; Map layer by Esri",
      });

      esriBase.addTo(map);
    })
    .catch((error) => {
      console.error("Esri basemap error:", error);
    });
}
// MAP feedback form
const feedbackPanel = document.getElementById("feedback-panel");
const feedbackForm = document.getElementById("feedback-form");

function configureFeedbackForm() {
  const config = window.MAP_CONFIG.feedback.form;
  if (!config) return;

  const container = document.getElementById("feedback-fields");

  if (!container) return;

  container.replaceChildren();

  config.fields.forEach((field) => {
    if (!field.id) return;

    const supportedTypes = ["text", "textarea", "select"];

    if (!supportedTypes.includes(field.type)) {
      console.warn("Unsupported feedback field type:", field.type);
      return;
    }

    // Create a container for this field
    const wrapper = document.createElement("div");
    wrapper.className = "feedback-field";

    // Create the label
    const label = document.createElement("label");

    const inputId = "fb-" + field.id;

    label.htmlFor = inputId;
    label.textContent = field.label || field.id;

    // Required field indicator
    if (field.required === true) {
      const marker = document.createElement("span");

      marker.className = "required-marker";
      marker.textContent = " *";
      marker.setAttribute("aria-hidden", "true");

      label.appendChild(marker);
    }

    // Create the appropriate input
    let input;

    switch (field.type) {
      case "textarea":
        input = document.createElement("textarea");
        input.rows = field.rows || 4;
        break;

      case "select":
        input = document.createElement("select");
        break;

      default:
        input = document.createElement("input");
        input.type = "text";
    }

    input.id = inputId;
    input.name = field.id;

    input.required = field.required === true;

    if (field.type !== "select") {
      input.placeholder = field.placeholder || "";
    }

    if (field.readOnly === true && field.type !== "select") {
      input.readOnly = true;
    }

    // Add label and input
    wrapper.appendChild(label);
    wrapper.appendChild(input);

    container.appendChild(wrapper);
  });

  // Optional privacy notice
  let notice = document.getElementById("fb-privacy-notice");

  if (!notice) {
    notice = document.createElement("div");
    notice.id = "fb-privacy-notice";
    notice.className = "feedback-privacy-notice";

    feedbackForm.querySelector(".feedback-buttons").before(notice);
  }

  notice.textContent = config.privacyNotice || "";
  notice.hidden = !config.privacyNotice;
}

configureFeedbackForm();

document.getElementById("feedback-title").textContent =
  window.MAP_CONFIG.feedback.title || "Map Feedback";

// Make the feedback panel draggable

const feedbackDragHandle = document.getElementById("feedback-drag-handle");

let feedbackDrag = null;

feedbackDragHandle.addEventListener("pointerdown", function (e) {
  if (e.button !== 0) return;

  const rect = feedbackPanel.getBoundingClientRect();

  feedbackDrag = {
    startX: e.clientX,
    startY: e.clientY,
    left: rect.left,
    top: rect.top,
  };

  // Switch from right positioning to left positioning
  feedbackPanel.style.left = rect.left + "px";
  feedbackPanel.style.top = rect.top + "px";
  feedbackPanel.style.right = "auto";

  feedbackDragHandle.setPointerCapture(e.pointerId);

  e.preventDefault();
});

feedbackDragHandle.addEventListener("pointermove", function (e) {
  if (!feedbackDrag) return;

  const dx = e.clientX - feedbackDrag.startX;
  const dy = e.clientY - feedbackDrag.startY;

  let newLeft = feedbackDrag.left + dx;
  let newTop = feedbackDrag.top + dy;

  // Keep the panel within the browser window
  const maxLeft = Math.max(0, window.innerWidth - feedbackPanel.offsetWidth);

  const maxTop = Math.max(0, window.innerHeight - feedbackPanel.offsetHeight);

  newLeft = Math.max(0, Math.min(newLeft, maxLeft));
  newTop = Math.max(0, Math.min(newTop, maxTop));

  feedbackPanel.style.left = newLeft + "px";
  feedbackPanel.style.top = newTop + "px";
});

function stopFeedbackDrag() {
  feedbackDrag = null;
}

feedbackDragHandle.addEventListener("pointerup", stopFeedbackDrag);

feedbackDragHandle.addEventListener("pointercancel", stopFeedbackDrag);

let feedbackMarker = null;
let feedbackLocation = null;
let selectedFeedbackLayerId = null;
// Open feedback form at a selected location
let feedbackAvailable = false;

async function checkFeedbackAvailability() {
  const config = window.MAP_CONFIG.feedback;
  const endpoint = config.endpoints[config.mode];

  if (!endpoint) return false;

  try {
    const statusUrl = endpoint.replace(/\/$/, "") + "/status";

    const response = await fetch(statusUrl, {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) return false;

    const result = await response.json();
    return result.available === true;
  } catch {
    return false;
  }
}

let feedbackAreaBoundaryPromise = null;

async function loadFeedbackAreaRestriction() {
  const areaConfig = window.MAP_CONFIG.feedbackArea;
  const geometry = window.FeedbackAreaGeometry;

  if (
    typeof geometry?.validateFeedbackAreaConfig !== "function" ||
    typeof geometry.validateBoundary !== "function" ||
    typeof geometry.containsPoint !== "function" ||
    typeof geometry.containsPointInBounds !== "function"
  ) {
    throw new Error("Feedback area geometry helper is unavailable");
  }

  const areaType = geometry.validateFeedbackAreaConfig(areaConfig);

  if (areaType === "bounds") {
    return {
      type: areaType,
      bounds: areaConfig.bounds,
    };
  }

  if (!feedbackAreaBoundaryPromise) {
    feedbackAreaBoundaryPromise = fetch(areaConfig.boundaryFile, {
      cache: "no-store",
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(
            `Could not load feedback boundary: ${response.status}`,
          );
        }

        return response.json();
      })
      .then((boundary) => {
        geometry.validateBoundary(boundary);
        return boundary;
      })
      .catch((error) => {
        feedbackAreaBoundaryPromise = null;
        throw error;
      });
  }

  return {
    type: areaType,
    boundary: await feedbackAreaBoundaryPromise,
  };
}

async function isFeedbackLocationAllowed(latlng) {
  if (window.MAP_CONFIG.feedbackArea?.enabled !== true) {
    return true;
  }

  const area = await loadFeedbackAreaRestriction();
  const position = [latlng.lng, latlng.lat];

  if (area.type === "bounds") {
    return window.FeedbackAreaGeometry.containsPointInBounds(
      area.bounds,
      position,
    );
  }

  return window.FeedbackAreaGeometry.containsPoint(area.boundary, position);
}

async function openFeedbackForm(
  latlng,
  properties = null,
  feedbackConfig = null,
  layerConfig = null,
) {
  if (window.MAP_CONFIG.feedbackArea?.enabled === true) {
    try {
      const allowed = await isFeedbackLocationAllowed(latlng);

      if (!allowed) {
        closeFeedbackForm();
        alert("Feedback location must be inside the configured area.");
        return;
      }
    } catch (error) {
      closeFeedbackForm();
      console.error("Feedback area validation failed:", error);
      alert("The feedback area could not be checked. Feedback cannot be opened.");
      return;
    }
  }

  // Populate configured feedback dropdowns
  configureFeedbackSelects(layerConfig);

  feedbackLocation = latlng;

  // Remember which layer the feedback relates to
  selectedFeedbackLayerId = layerConfig?.id || null;

  // Remove previous temporary pin
  if (feedbackMarker) {
    map.removeLayer(feedbackMarker);
  }

  // Drop new pin
  feedbackMarker = L.marker(latlng).addTo(map);

  // Display coordinates
  document.getElementById("fb-coordinates").textContent =
    "Latitude: " +
    latlng.lat.toFixed(6) +
    " | Longitude: " +
    latlng.lng.toFixed(6);

  // Populate feedback fields from the selected feature
  // using the mappings defined in config.js and layers.json

  const fieldMappings = feedbackConfig?.fields || {};

  const configuredFields = window.MAP_CONFIG.feedback?.form?.fields || [];

  configuredFields.forEach((fieldConfig) => {
    // Only populate fields configured to use feature attributes
    if (fieldConfig.source !== "feature") return;

    const input = feedbackForm.elements.namedItem(fieldConfig.id);

    if (!input) return;

    // Resolve the logical attribute name to the
    // actual GeoJSON property for the selected layer
    const attribute = fieldMappings[fieldConfig.attribute];

    input.value =
      properties && attribute ? String(properties[attribute] ?? "").trim() : "";
  });

  feedbackPanel.hidden = false;

  // Check whether feedback submission is available
  const submitButton = feedbackForm.querySelector('[type="submit"]');

  submitButton.disabled = true;

  let statusMessage = document.getElementById("fb-status-message");

  if (!statusMessage) {
    statusMessage = document.createElement("div");
    statusMessage.id = "fb-status-message";
    statusMessage.style.marginTop = "10px";
    statusMessage.style.fontSize = "12px";
    statusMessage.style.fontStyle = "italic";
    statusMessage.style.color = "#a65e00";
    statusMessage.style.lineHeight = "1.4";
    statusMessage.style.marginBottom = "8px";

    submitButton.before(statusMessage);
  }

  statusMessage.textContent = "Checking feedback availability...";

  checkFeedbackAvailability().then((available) => {
    feedbackAvailable = available;

    submitButton.disabled = !available;

    statusMessage.textContent = available
      ? ""
      : "DEMO MODE: This form is provided to demonstrate the feedback functionality. Feedback cannot currently be submitted because the feedback service has not been configured or is unavailable.";
  });
}

// Clicking empty map space
map.on("click", function (e) {
  openFeedbackForm(e.latlng);
});

// Cancel or close feedback
function closeFeedbackForm() {
  feedbackPanel.hidden = true;

  if (feedbackMarker) {
    map.removeLayer(feedbackMarker);
    feedbackMarker = null;
  }

  feedbackLocation = null;
  selectedFeedbackLayerId = null;
}

// Cancel button
document
  .getElementById("fb-cancel")
  .addEventListener("click", closeFeedbackForm);

// X close button
document
  .getElementById("feedback-close")
  .addEventListener("click", closeFeedbackForm);

// Prevent form interactions from moving the map
L.DomEvent.disableClickPropagation(feedbackPanel);
L.DomEvent.disableScrollPropagation(feedbackPanel);

function collectFeedbackFields() {
  const fields = {};

  const configuredFields = window.MAP_CONFIG.feedback?.form?.fields || [];

  configuredFields.forEach((fieldConfig) => {
    const input = feedbackForm.elements.namedItem(fieldConfig.id);

    if (!input || input.disabled) return;

    fields[fieldConfig.id] = input.value.trim();
  });

  return fields;
}

async function submitMapFeedback(feedback) {
  const config = window.MAP_CONFIG.feedback;

  const endpoint = config.endpoints[config.mode];

  if (!endpoint) {
    throw new Error("Invalid feedback configuration");
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(feedback),
  });

  if (!response.ok) {
    throw new Error(`Feedback submission failed: ${response.status}`);
  }

  return { success: true };
}
// Handle feedback submission
feedbackForm.addEventListener("submit", async function (e) {
  e.preventDefault();

  if (!feedbackAvailable) {
    alert("Feedback submission is not available in this demonstration.");
    return;
  }

  if (!feedbackLocation) {
    alert("Please select a location on the map.");
    return;
  }

  // Build generic feedback submission
  const feedback = {
    latitude: feedbackLocation.lat,
    longitude: feedbackLocation.lng,
    layerId: selectedFeedbackLayerId,
    fields: collectFeedbackFields(),
  };

  try {
    await submitMapFeedback(feedback);

    feedbackPanel.hidden = true;
    feedbackForm.reset();

    if (feedbackMarker) {
      map.removeLayer(feedbackMarker);
      feedbackMarker = null;
    }

    feedbackLocation = null;

    selectedFeedbackLayerId = null;

    setTimeout(() => {
      alert("Feedback submitted successfully.");
    }, 100);
  } catch (error) {
    console.error("Feedback submission failed:", error);
    alert("Feedback could not be saved.");
  }
});

const legendItems = new Map();

function highlightLegendCategory(layerId, categoryName) {
  legendItems.forEach((item) => {
    item.classList.remove("category-highlight");
  });

  const legendKey = JSON.stringify([
    layerId,
    String(categoryName ?? "").trim(),
  ]);

  const item = legendItems.get(legendKey);

  if (item) {
    item.classList.add("category-highlight");
  }
}

// Searchable features
const searchableFeatures = [];

// Temporary highlighting for search results
const searchHighlightLayer = L.featureGroup().addTo(map);

// Clear search highlighting
function clearSearchSelection() {
  searchHighlightLayer.clearLayers();
}

function highlightSearchMatches(matches) {
  // Remove previous search highlighting
  searchHighlightLayer.clearLayers();

  matches.forEach((item) => {
    // Copy the feature geometry without changing
    // the original classified layer
    const geometry = item.layer.toGeoJSON();

    const highlight = L.geoJSON(geometry, {
      // Highlight lines and polygon outlines
      style: {
        color: "#FF00FF",
        weight: 7,
        opacity: 0.7,
        fillOpacity: 0,
      },

      // Highlight point features
      pointToLayer: function (feature, latlng) {
        return L.circleMarker(latlng, {
          radius: 10,
          color: "#FF00FF",
          weight: 3,
          fillOpacity: 0,
        });
      },

      // Don't intercept map interactions
      interactive: false,
    });

    searchHighlightLayer.addLayer(highlight);
  });

  // Zoom to the combined extent
  const bounds = searchHighlightLayer.getBounds();

  if (bounds.isValid()) {
    map.fitBounds(bounds, {
      padding: [40, 40],
      maxZoom: 17,
    });
  }
}

const searchInput = document.getElementById("feature-search-input");
const searchResults = document.getElementById("feature-search-results");

function updateFeatureSearch() {
  const query = searchInput.value.trim().toLowerCase();

  searchResults.replaceChildren();

  // Clear highlighting when the search changes
  searchHighlightLayer.clearLayers();

  if (!query) return;

  // Find all matching features
  const allMatches = searchableFeatures.filter((item) =>
    item.searchText.includes(query),
  );

  // Limit the individual results displayed
  const matches = allMatches.slice(0, 20);

  if (matches.length === 0) {
    const message = document.createElement("div");
    message.style.padding = "10px";
    message.textContent = "No matching features";
    searchResults.appendChild(message);
    return;
  }

  // Option to select and zoom to all matching features
  if (allMatches.length > 1) {
    const allButton = document.createElement("button");

    allButton.type = "button";
    allButton.className = "feature-search-result search-all-results";

    allButton.textContent = `All matching features (${allMatches.length})`;

    allButton.addEventListener("click", function (e) {
      L.DomEvent.stop(e);

      highlightSearchMatches(allMatches);

      // Close the search results list
      searchResults.replaceChildren();
    });

    searchResults.appendChild(allButton);

    const clearButton = document.createElement("button");

    clearButton.type = "button";
    clearButton.className = "feature-search-result";
    clearButton.textContent = "Clear selection";

    clearButton.addEventListener("click", function (e) {
      L.DomEvent.stop(e);

      clearSearchSelection();
      searchResults.replaceChildren();
    });

    searchResults.appendChild(clearButton);
  }

  matches.forEach((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "feature-search-result";

    // Display the configured search values
    const description = item.values.filter((value) => value !== "").join(" | ");

    // Get the feature's classification
    const classification = item.classificationField
      ? String(item.properties[item.classificationField] ?? "").trim()
      : "";

    // Read the configured display mode
    const displayMode = item.classificationDisplay;

    // Add the searchable feature description
    button.appendChild(document.createTextNode(description + " "));

    // Decide what appears in brackets
    const bracketText =
      displayMode === "inline" && classification
        ? classification
        : item.layerName;

    // Add the secondary text
    const secondaryLabel = document.createElement("span");
    secondaryLabel.className = "search-layer-name";
    secondaryLabel.textContent = `(${bracketText})`;

    button.appendChild(secondaryLabel);

    // Configure the hover tooltip
    if (displayMode === "tooltip" && classification) {
      button.title = classification;
    } else if (displayMode === "inline" && classification) {
      button.title = item.layerName;
    }

    button.addEventListener("click", () => {
      // Handle lines and polygons
      if (typeof item.layer.getBounds === "function") {
        const bounds = item.layer.getBounds();

        if (bounds.isValid()) {
          map.fitBounds(bounds, {
            padding: [40, 40],
            maxZoom: 17,
          });
        }

        // Handle point markers
      } else if (typeof item.layer.getLatLng === "function") {
        map.setView(item.layer.getLatLng(), Math.max(map.getZoom(), 15));
      }

      // Open popup if one exists
      if (item.layer.getPopup()) {
        item.layer.openPopup();
      }

      searchResults.replaceChildren();
    });

    searchResults.appendChild(button);
  });
}

searchInput.addEventListener("input", updateFeatureSearch);

// Prevent clicks and scrolling in search results moving the map
L.DomEvent.disableClickPropagation(document.getElementById("feature-search"));

L.DomEvent.disableScrollPropagation(document.getElementById("feature-search"));

// Map extent layer, accessible to the legend
let mapExtentLayer;

// Load saved feedback and display it on the map
async function loadFeedback() {
  try {
    const config = window.MAP_CONFIG.feedback;
    const endpoint = config.endpoints[config.mode];

    // Use real feedback when the server is available
    const available = await checkFeedbackAvailability();

    // Otherwise use demonstration feedback
    const demoMode = !available;

    const feedbackUrl = demoMode ? config.demoFile : endpoint;

    const response = await fetch(feedbackUrl, {
      cache: "no-store",
    });

    if (!response.ok) {
      throw new Error("Could not load feedback");
    }

    const feedback = await response.json();

    // Remove previously loaded markers
    feedbackLayer.clearLayers();

    feedback.forEach((item) => {
      const lat = Number(item.Latitude);
      const lng = Number(item.Longitude);

      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return;
      }

      // Create feedback point
      const marker = L.circleMarker([lat, lng], {
        pane: "feedbackPane",
        radius: 7,
        color: "#222222",
        weight: 2,
        fillColor: "#FF00FF",
        fillOpacity: 0.9,
      });

      // Build popup
      const popup = document.createElement("div");

      if (demoMode) {
        const demoLabel = document.createElement("div");

        demoLabel.textContent = "SAMPLE FEEDBACK";
        demoLabel.style.fontSize = "11px";
        demoLabel.style.fontWeight = "bold";
        demoLabel.style.color = "#a65e00";
        demoLabel.style.marginBottom = "6px";

        popup.appendChild(demoLabel);
      }

      // Read feedback field display configuration
      const configuredFields = window.MAP_CONFIG.feedback?.form?.fields || [];

      const fieldConfigs = new Map(
        configuredFields.map((field) => [field.id, field]),
      );

      // Build popup rows from submitted fields
      const fields = Object.entries(item.fields || {})
        .filter(([key]) => {
          const config = fieldConfigs.get(key);

          // Hide fields explicitly excluded from popups
          return config?.showInPopup !== false;
        })
        .map(([key, value]) => {
          const config = fieldConfigs.get(key);

          return [config?.label || key, value];
        });

      // Add submission date
      fields.push(["Date", item.SubmittedAt]);

      fields.forEach(([label, value]) => {
        if (!value) return;

        const row = document.createElement("div");

        const heading = document.createElement("strong");
        heading.textContent = label + ": ";

        row.appendChild(heading);
        row.appendChild(document.createTextNode(String(value)));

        popup.appendChild(row);
      });

      marker.bindPopup(popup);

      // Clicking feedback should not open the submission form
      marker.on("click", function (e) {
        L.DomEvent.stopPropagation(e);
      });

      marker.addTo(feedbackLayer);
    });

    console.log("Feedback records loaded:", feedback.length);
  } catch (error) {
    console.error("Error loading feedback:", error);
  }
}

// Load feedback when the page opens
loadFeedback();

const helpButton = document.getElementById("help-button");
const helpPanel = document.getElementById("help-panel");
const helpClose = document.getElementById("help-close");

helpButton.addEventListener("click", () => {
  helpPanel.hidden = !helpPanel.hidden;
  helpButton.setAttribute("aria-expanded", String(!helpPanel.hidden));
});

helpClose.addEventListener("click", () => {
  helpPanel.hidden = true;
  helpButton.setAttribute("aria-expanded", "false");
  helpButton.focus();
});

// Prevent clicks inside the panel from affecting the Leaflet map
L.DomEvent.disableClickPropagation(helpPanel);
L.DomEvent.disableScrollPropagation(helpPanel);
L.DomEvent.disableClickPropagation(helpButton);

loadAdditionalLayers().catch((error) => {
  console.error("Error loading additional layers:", error);
});
