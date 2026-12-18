# Layer Configuration Guide

This guide documents `layers.json` for the Generic Leaflet Application. It reflects the current `app.js` implementation and the DORAS example configuration. Edit a copy of the working configuration and test each change in the browser.

## 1. How the files work together

- **`layers.json`** describes the GeoJSON layers: data sources, styles, legends, search, popups and layer-specific feedback mappings.
- **`config.js`** controls application-wide settings, basemap selection and the feedback form's field IDs, labels, input types and dropdown sources.
- **`app.js`** reads these settings and builds the map.
- **`feedback-area.js`** supplies shared point-in-polygon checks for the browser and local server.
- **`data/`** typically contains GeoJSON files and classification catalogues, although paths can point elsewhere if accessible to the browser.

`layers.json` must be valid JSON: no comments, trailing commas or JavaScript expressions. Paths are resolved relative to the served page URL, not relative to `layers.json` itself.

## 2. Minimal layer

A simple GeoJSON layer can be configured as follows:

```json
{
  "layers": [
    {
      "id": "parks",
      "name": "Parks",
      "source": "data/parks.geojson",
      "visible": true,
      "style": {
        "mode": "simple",
        "color": "#338855",
        "weight": 2,
        "fillOpacity": 0.2
      },
      "legend": {
        "enabled": true,
        "mode": "simple",
        "title": "Parks",
        "label": "Park boundaries"
      },
      "popup": [
        { "field": "PARK_NAME", "label": "Park name" }
      ]
    }
  ]
}
```

Use actual property names from your GeoJSON. The application iterates through `layers` in order. Each entry should have a unique `id`.

## 3. Layer-level properties

| Property | Purpose and current behaviour |
|---|---|
| `id` | Unique key used by layer controls, feedback records and legend highlighting. |
| `name` | Display name used in headings, search results and layer controls. |
| `source` | URL/path to a GeoJSON file. A failed request logs an error and skips that layer. |
| `visible` | When truthy, adds the layer to the map initially. If omitted, it is not added initially. |
| `initialExtent` | When truthy, this layer supplies the initial `fitBounds()` extent. If multiple layers set it, the last one processed wins. |
| `bringToFront` | When truthy, identifies the layer to call `bringToFront()` on after loading. If multiple layers set it, the last one processed wins. |
| `showInLayerControl` | When truthy, adds a visibility checkbox to the legend control. |
| `exclude` | Optional feature filter; see below. |
| `classification` | Optional catalogue used for category colours and classification dropdowns. |
| `style` | Leaflet style settings, either `simple` or `categorical`. |
| `legend` | Optional simple or categorical legend. |
| `popup` | List of attributes to show when a feature popup is opened. |
| `interactions` | Hover highlighting and click action. |
| `search` | Attributes included in the feature-search index. |
| `feedback` | Layer-specific feedback enablement and feature-attribute mappings. |

**Implementation note:** `initialExtent` and `bringToFront` currently select one layer each, rather than managing a priority stack. Avoid setting them on multiple layers unless you intend the last configured one to win.

## 4. Filtering features

```json
"exclude": {
  "field": "DORAS_Typology",
  "values": ["map extent"]
}
```

Features whose specified property matches a listed value are omitted. The comparison trims whitespace and ignores case. Without `exclude`, all features pass the filter. Check that the `field` exists in your GeoJSON.

## 5. Styling

### Simple style

```json
"style": {
  "mode": "simple",
  "color": "#333333",
  "weight": 1.5,
  "opacity": 0.6,
  "fillOpacity": 0
}
```

For `simple` mode, `app.js` passes the remaining style properties to Leaflet. Use appropriate Leaflet path options for lines or polygons, such as `color`, `weight`, `opacity`, `fillColor` and `fillOpacity`.

### Categorical style

```json
"style": {
  "mode": "categorical",
  "field": "DORAS_Typology",
  "catalogue": "data/DORAS_Typologies.json",
  "valueField": "Value",
  "colourField": "HexColour",
  "defaultColour": "#808080",
  "unclassifiedColour": "#E8DDB5",
  "weight": 4,
  "opacity": 1
}
```

The category is read from the GeoJSON property named by `field`. Its colour is looked up in the loaded category map. Missing categories use `defaultColour`; empty or exactly `Unclassified` values use `unclassifiedColour` and a thinner line (weight 2). These special behaviours are in the current `createLayerStyle()` implementation.

**Important:** If a layer has a `classification.catalogue`, the current loader builds the category-colour map from **`classification`**, not independently from `style.catalogue`. Keep the two definitions consistent, particularly their category values. When there is no `classification` object, a categorical style can load colours from its own `style.catalogue`.

## 6. Classification catalogues

Example:

```json
"classification": {
  "field": "DORAS_Typology",
  "catalogue": "data/DORAS_Typologies.json",
  "valueField": "Value",
  "colourField": "HexColour",
  "sortField": "SortOrder",
  "groupField": "StreetEnvironment",
  "guidancePageField": "GuidancePage",
  "guidanceTextField": "Guidance",
  "feedbackOptions": true
}
```

The catalogue must be a JSON **array of objects**. A simplified example record is:

```json
{
  "Value": "Connector street",
  "HexColour": "#557799",
  "SortOrder": 20,
  "StreetEnvironment": "Urban",
  "GuidancePage": 23,
  "Guidance": "Example guidance text"
}
```

These values are illustrative, not authoritative DORAS definitions.

- `valueField` identifies the category value.
- `colourField` supplies its colour.
- `sortField` is interpreted numerically in the current code.
- `groupField` can group legend entries and is also recorded in classification definitions.
- `guidancePageField` and `guidanceTextField` supply optional guidance metadata.
- `feedbackOptions: true` marks a catalogue as a fallback for classification dropdowns opened without a selected layer. The first matching layer configuration is used.

When feedback opens for a selected layer, its own `classification` is preferred. The `source: "classification"` dropdown in `config.js` reads these catalogue settings. It does not use a hardcoded DORAS field name.

## 7. Legends

### Simple legend

```json
"legend": {
  "enabled": true,
  "mode": "simple",
  "title": "Boundary",
  "label": "Study area"
}
```

The symbol uses the layer's `style.color` and `style.weight`.

### Categorical legend

```json
  "legend": {
        "enabled": true,
        "title": "DORAS Typologies",
        "collapsibleTitle": true,
        "mode": "categorical",
        "groupField": "StreetEnvironment",
        "labelField": "Value",
        "colourField": "HexColour",
        "sortField": "SortOrder",
        "guidanceDocument": "TS 0066_1.00_Design of roads and street with bookmarks_opt.pdf",
        "guidancePageField": "GuidancePage",
        "guidanceTextField": "Guidance",
        "collapsibleGroups": true,
        "rememberState": true
      },

```

For the complete working layer and catalogue configuration, see [`layers.json`](./layers.json), layer ID `doras_roads`.

- The legend is built from catalogue records loaded via `classification.catalogue`.
- `sortField` is numeric; a text sort requires a code change.
- `groupField` inserts a heading whenever the group changes in the sorted records. For a single heading per group, ensure the sort order keeps records of that group together.
- If `guidanceDocument` and a positive integer page are present, the label links to `document.pdf#page=N` in a new tab.
- `guidanceTextField` is shown as a tooltip on the label.
- Hover highlighting uses a **layer ID + category label** key, allowing the same label in different layers. For reliable matching, the legend `labelField` values should match the feature classification values.

### Collapsible controls and saved state

These options belong inside each layer's `legend` object. Each option is enabled only by the JSON boolean `true`; omitted or `false` values disable it.

| Setting | Default | Behaviour |
|---|---|---|
| `collapsibleTitle` | `false` | Makes the layer title toggle that layer's legend contents. Works with enabled simple and categorical legends. |
| `collapsibleGroups` | `false` | Makes categorical group headings toggle their category lists. Requires `mode: "categorical"` and a `groupField`. |
| `rememberState` | `false` | Saves and restores this layer's title and group collapse states in browser `localStorage`. It does not enable collapsing by itself. |

Layer-title state is keyed by the layer's `id`; group state is keyed by the layer ID and group name. Individual layer and group states are independent. If `rememberState` is omitted or `false`, the controls still work, but those individual states are not saved or restored. Browser storage being unavailable does not disable the collapse controls.

The overall Hide/Show control is configured separately in `config.js` under `MAP_CONFIG.legend`. `collapsible: true` enables that control; if omitted or false, it is disabled. `collapseBelow` is a pixel-width threshold and defaults to `900`. When there is no saved overall state, the legend starts collapsed when its width is at or below that threshold.

The overall state is saved independently of per-layer `rememberState`. **Restore defaults** expands the current legend, layer titles, and groups, and removes only the saved legend-collapse entry from `localStorage`. It does not change map settings. After a refresh, the overall legend can again start collapsed if the responsive default applies.

## 8. Popups

```json
"popup": [
  { "field": "ROAD_NAME", "label": "Road name" },
  { "field": "ROAD_NUMBER", "label": "Road number" }
]
```

You can also list simple field-name strings. Empty or missing values are skipped. Popup values are inserted as text nodes rather than HTML, which avoids interpreting submitted property text as markup.

Use `"popup": []` to omit the configured feature popup.

## 9. Feature interactions

```json
"interactions": {
  "highlightLegend": true,
  "clickAction": "feedback"
}
```

- `highlightLegend: true` highlights the corresponding category on mouseover and clears it on mouseout. It needs a `classification.field` and a matching legend entry.
- `clickAction: "feedback"` opens the feedback form **only when** the layer also has `feedback.enabled: true`.

The reviewed code does not implement arbitrary `clickAction` values. Features may also have configured popups; test click behaviour when both popups and feedback are enabled.

## 10. Search

```json
"search": {
  "fields": ["ROAD_NAME", "ROAD_NUMBER"],
  "classificationDisplay": "inline"
}
}
```

Features with at least one nonempty searchable value are indexed. Search is case-insensitive substring matching across the concatenated values. Individual results are limited to the first 20 matches. An "All matching features" option allows users to highlight every matching feature and zoom to their combined extent, without changing the underlying feature styling or interactions.

Use `"fields": []` or omit `search` to exclude the layer from search.

Search results can display the feature's classification either inline or as a hover tooltip, using the layer's configured `classification.field`.

Set `classificationDisplay` to `"inline"` to show the classification beside each result, `"tooltip"` to show it on hover, or `"none"` to hide it. The default is `"tooltip"` if omitted.

## 11. Feedback mappings: `layers.json` versus `config.js`

The **form** belongs in `config.js`; the **actual GeoJSON attribute names** belong in `layers.json`.

For example, set `form.fields` in `config.js` like this after `MAP_CONFIG` has been defined:

```javascript
window.MAP_CONFIG.feedback.form.fields = [
  {
    id: "featureName",
    type: "text",
    label: "Road name",
    source: "feature",
    attribute: "name",
  },
  {
    id: "existingClassification",
    type: "text",
    label: "Existing typology",
    source: "feature",
    attribute: "classification",
    readOnly: true,
  },
];
```

In the corresponding layer in `layers.json`:

```json
"feedback": {
  "enabled": true,
  "fields": {
    "name": "ROAD_NAME",
    "classification": "DORAS_Typology"
  }
}
```

This resolves as follows:

- Form field `featureName` → logical attribute `name` → GeoJSON property `ROAD_NAME`.
- Form field `existingClassification` → logical attribute `classification` → GeoJSON property `DORAS_Typology`.

For another dataset, keep the form's logical mappings or change them deliberately, then supply the appropriate GeoJSON properties for that layer. The form can also open on empty map space; in that case feature-derived fields are cleared.

`"feedback": false` is used in the sample for layers that do not support feedback. The interaction code checks `layerConfig.feedback?.enabled` before attaching a feedback click action.

**Privacy:** `showInPopup` is defined on form fields in `config.js`, not in `layers.json`. The local server must filter private fields from public GET responses; hiding a value in the browser alone is not security. The current local implementation treats only an explicit `showInPopup: false` as hidden, so review every new field before publishing feedback.

### Geographic feedback restriction (`config.js`)

`feedbackArea` is an optional top-level property of `window.MAP_CONFIG`, alongside `feedback` and `legend`. Add it to the existing object:

```javascript
window.MAP_CONFIG = {
  // Keep the existing map, feedback and legend settings here.
  feedbackArea: {
    enabled: true,
    boundaryFile: "data/Tweed_Shire_Boundary.geojson",
    bufferMeters: 0,
  },
};
```

Replace the example path with a polygon GeoJSON file for your project. The boundary is read independently of map layers, visibility, viewport and zoom.

- Set `enabled: true` to restrict feedback locations to the configured area; omit `feedbackArea` or set `enabled: false` to disable the restriction.
- Configure exactly one area source: `boundaryFile` or `bounds`. Setting both or neither while enabled is an error.
- `bufferMeters` must currently be `0`. Non-zero buffers are not supported; the local Node.js server fails to start if an enabled restriction specifies a non-zero or invalid buffer.
- When enabled, the browser checks a location before opening the feedback form. The local Node.js server independently checks submitted coordinates and returns HTTP `400` for locations outside the permitted area, before writing feedback to CSV.
- If an enabled boundary file is missing, outside the application directory, or invalid GeoJSON, the local server fails to start with an error.
- Invalid or incomplete bounds also prevent the local server from starting.

Alternatively, use a rectangular extent when a polygon file is unavailable:

```javascript
window.MAP_CONFIG.feedbackArea = {
  enabled: true,
  bounds: {
    north: -28.10,
    south: -28.60,
    west: 153.10,
    east: 153.70,
  },
  bufferMeters: 0,
};
```

The coordinates above are illustrative. Bounds are finite numeric degrees: latitude must be between `-90` and `90`, longitude between `-180` and `180`, `south` must be less than `north`, and `west` must be less than `east`. This supports ordinary non-wrapping rectangles, not extents that cross the antimeridian. Points on any edge or corner are included. A rectangle is less precise than an irregular polygon and permits locations throughout its full extent.

The client and local server use the shared geometry helper, so both apply the same inclusion rules. The server check is essential because client-side validation can be bypassed. A replacement API must independently validate against the configured boundary or bounds; see the deployment guidance.

## 12. Multiple layers and drawing order

- The order of entries in `layers` controls loading order, but asynchronous basemap loading can affect visual stacking.
- `bringToFront` currently selects the last flagged layer for a final `bringToFront()` call.
- Esri reference labels use their own pane above the coloured GeoJSON features; OSM uses a conventional tile layer. Basemap selection is configured separately in `config.js`.
- The feedback marker pane is created separately from the layer definitions.
- The legend control can show multiple layer sections and optional visibility checkboxes.

## 13. Adding a new dataset: checklist

1. Save a working copy or commit before editing.
2. Put a browser-accessible GeoJSON file in `data/` or set another valid URL in `source`.
3. Inspect its actual property names and geometry types.
4. Add a new object to `layers` with a unique `id`, `name`, `source`, `visible` and `style`.
5. If categorical, provide a JSON array catalogue and matching `classification`/`style` mappings.
6. Add `legend`, `popup` and `search` settings as needed.
7. Add `interactions` and `feedback` mappings only if feedback is intended for that layer.
8. Refresh with Ctrl+Shift+R. Check the browser Console and Network tab for missing files or JSON errors.
9. Verify colours, legend groups, search results, popup values, hover highlighting and feedback field population.
10. Test with two classified layers sharing a category label to confirm independent highlighting.

## 14. Common problems

| Symptom | Check |
|---|---|
| Layer does not appear | `source` path, network response, GeoJSON validity, `visible`, `exclude` filter. |
| Wrong categorical colours | Actual feature property, category spelling, catalogue `valueField`/`colourField`, and classification-versus-style catalogue precedence. |
| Legend missing | `legend.enabled`, `legend.mode`, classification catalogue records. |
| Legend groups repeat | Sort order does not keep records with the same `groupField` together. |
| Hover does not highlight | `interactions.highlightLegend`, `classification.field`, legend label/category value matching. |
| Search finds nothing | `search.fields` names and nonempty values in the GeoJSON. |
| Feedback feature values blank | `config.js` field `source: "feature"` and `attribute` logical key, plus the layer's `feedback.fields` mapping. |
| Classification dropdown empty | Catalogue URL, `valueField`, selected layer classification or a fallback `feedbackOptions: true` layer. |
| Guidance link wrong | PDF path, numeric guidance page and `guidancePageField`. |

## 15. Current limitations to keep in mind

This guide describes observed behaviour in the reviewed code, not a complete future schema. In particular:

- Only `simple` and `categorical` style and legend modes were reviewed.
- Legend and dropdown `sortField` handling is numeric.
- Only the last `initialExtent` and `bringToFront` layer is retained.
- Categorical style and classification definitions can overlap; keep their mappings consistent.
- The current `loadAdditionalLayers()` is intended for initial loading, not repeated hot reloads of the whole map without cleanup.

For production hosting and feedback API responsibilities, see [Deployment README](DEPLOYMENT_README.md). For application-wide settings, see [Main README](README.md) and `config.js`.
