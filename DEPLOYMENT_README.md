# Generic Leaflet Application
## Deployment and Maintenance Guide

**Status:** Working configurable mapping application tested locally with DORAS example data. Production hosting, API implementation, security review and organisational approvals remain the responsibility of the deploying team.

This guide describes the current application contract, not a guarantee of production readiness. It is intended for a developer or Digital team deploying the application with a different backend.

## 1. Overview

The application uses one `index.html` with a configurable Esri Light Gray Canvas or OpenStreetMap basemap. GeoJSON layers, styling, classifications, legends, search, feature popups and feedback interactions are driven primarily by `layers.json` and `config.js`.

The browser-side application is static HTML, CSS and JavaScript. `server.js` is a **local development/reference server**, not a required production hosting technology. The production backend may use any suitable platform provided it implements the documented API contract and independently enforces security controls.

See [Main README](README.md) for local setup and [Layer Configuration Guide](LAYERS_CONFIG_GUIDE.md) for layer options.

## 2. Files and packaging

| File or folder | Role | Production requirement |
|---|---|---|
| `index.html` | Page structure | Required |
| `styles.css` | Application and basemap-specific styling | Required |
| `app.js` | Map, legend, search and feedback logic | Required |
| `feedback-area.js` | Shared feedback boundary validation helper | Required |
| `config.js` | Public browser configuration | Required |
| `layers.json` | Layer configuration | Required |
| `data/` | Referenced GeoJSON, catalogues and demonstration feedback | Include only referenced, approved files |
| `icons/`, `images/`, `info/` | Referenced assets, if any | Include only what is used |
| Guidance PDFs | Optional legend guidance links | Include when configured and redistribution is permitted |
| `server.js` | Local feedback and static-file server | Reference only, unless explicitly adopted and hardened |
| `README.md`, `LAYERS_CONFIG_GUIDE.md` | Developer documentation | Recommended for handover |

Also include applicable third-party licence notices and any library assets that are hosted locally. Check the actual `<script>` and `<link>` references in `index.html` before packaging.

**Never package or publish:** actual feedback CSVs, credentials, private keys, `.env` files, local VM settings, or unrelated repository material. A file excluded from a ZIP may still be exposed if it is committed to a public Git repository or remains in Git history.

## 3. Browser configuration

The application expects `config.js` to define `window.MAP_CONFIG` **before `app.js` executes**. The relevant shape is:

```javascript
window.MAP_CONFIG = {
  map: {
    defaultCentre: [-28.33, 153.45],
    defaultZoom: 12,
    maxZoom: 19,
    basemap: "esri" // or "osm"
  },
  feedback: {
    enabled: true,
    title: "Map Feedback",
    mode: "local", // or "api"
    endpoints: {
      local: "/feedback",
      api: "/api/doras/feedback" // example only; replace for deployment
    },
    demoFile: "data/sample_feedback.json",
    form: { fields: [] }
  },
  legend: { position: "bottomright" }
};
```

This is a **partial example**, not a replacement for the working `config.js`. The complete form definitions and other settings must be retained.

- `basemap: "esri"` uses Esri Light Gray Canvas and a separate reference-label layer above GeoJSON features.
- `basemap: "osm"` uses OpenStreetMap raster tiles. Basemap-specific CSS controls the visual treatment.
- `layers.json` defines all configured GeoJSON layers and their attributes. DORAS property names are examples, not requirements of the application engine.
- `config.js` is delivered to browsers and is publicly readable. **Never place secrets, private CSV paths or privileged credentials in it.**
- Relative asset URLs depend on the page's deployed location. Root-relative endpoints such as `/feedback` or `/api/...` refer to the origin root, not a GitHub Pages subfolder. Verify routing if deploying under a subpath or different origin.

The current browser implementation uses the configured feedback endpoint for POST and GET and derives the availability URL by appending `/status`. If the production API has different routes, update the configuration and, where necessary, the client code together.

## 4. Local development server

From the `leaflet_generic` directory:

```powershell
node server.js
```

The supplied server defaults to `127.0.0.1:3002`, unless environment variables override it. Open `http://localhost:3002/` on the same machine.

| Environment variable | Purpose |
|---|---|
| `HOST` | Bind address; default `127.0.0.1` |
| `PORT` | HTTP port; default `3002` |
| `FEEDBACK_FILE` | Absolute or relative path to feedback CSV; defaults to a `local-data` file under the application directory if unset |

Prefer setting `FEEDBACK_FILE` to a **private directory outside the web-served tree**. The local server's static-file restrictions are defence in depth, not a substitute for private storage. Keep the CSV out of Git and any public hosting package.

Changes to `server.js` require restarting Node.js. Browser-side changes usually require only a hard refresh (`Ctrl+Shift+R`). The local server is not designed as an unattended public production service.

## 5. Feedback API contract

A replacement backend must be compatible with the client-side request and response shapes below. Field identifiers are configured in `config.js` and are **not** fixed to DORAS.

### 5.1 `GET /feedback/status`

Expected successful JSON response:

```json
{ "available": true }
```

The client checks this endpoint before enabling submission. If unavailable, it disables submission and loads demonstration feedback. Do not expose sensitive internal diagnostics through the status endpoint.

### 5.2 `POST /feedback`

Request header: `Content-Type: application/json`

```json
{
  "latitude": -28.33,
  "longitude": 153.45,
  "layerId": "doras_roads",
  "fields": {
    "featureName": "Example Road",
    "existingClassification": "Connector street",
    "suggestedClassification": "Collector street",
    "comment": "Example feedback",
    "priority": "Medium",
    "submittedBy": "Example Reviewer"
  }
}
```

The example field IDs come from the current DORAS form configuration. Another application can use different field IDs. The client treats any successful 2xx response as a successful submission; the local server responds with:

```json
{ "success": true }
```

A production backend should:

- Validate a JSON object with finite latitude and longitude in the ranges `[-90,90]` and `[-180,180]` respectively; reject missing, null or nonnumeric coordinates rather than coercing them to zero.
- Validate `layerId` against an approved set when appropriate, including whether feedback is enabled for that layer.
- Validate submitted field IDs against a **trusted server-side** definition of the form, not client-provided settings.
- Enforce required fields, data types, maximum lengths and allowed dropdown values. Do not assume browser validation is sufficient.
- Enforce request-body size limits, rate limits, abuse prevention, authentication/authorisation as appropriate, and safe error responses.
- Store the full submission securely, including fields that must never be returned publicly.
- Return suitable HTTP statuses (`400` for invalid input, `413` for oversized bodies, `429` for rate limits, `500` only for server errors).

The local `server.js` provides basic field, coordinate, length and body-size validation, but its protections are not a complete production security design. Its local CSV writes are serialised only within that server process.

#### Geographic feedback restriction

The optional top-level `MAP_CONFIG.feedbackArea` setting can use either a polygon GeoJSON `boundaryFile` or rectangular `bounds` (`north`, `south`, `east`, and `west`). Configure exactly one when `enabled: true`. The browser checks locations before opening the form, and the local Node.js server checks them again before saving. Omitting the setting or setting `enabled: false` preserves existing coordinate and field validation without a geographic restriction.

`bufferMeters` must be `0`; non-zero buffers are not supported. The local server fails to start if an enabled restriction has invalid bounds, an invalid boundary file, or both/neither area sources configured. The boundary file must resolve within the application directory. Rectangle limits are inclusive, use ordinary non-antimeridian-crossing extents, and may be less precise than an irregular polygon.

A replacement production API must independently load its trusted boundary configuration and, when using a polygon, its GeoJSON. It must apply equivalent polygon or bounds validation and reject out-of-area submissions before storing them. Do not rely on the browser check or on a boundary path supplied by the request.

### 5.3 `GET /feedback`

The client expects a JSON **array** of records, with the following property names and nested field structure:

```json
[
  {
    "SubmittedAt": "2026-12-16T01:00:00.000Z",
    "Latitude": -28.33,
    "Longitude": 153.45,
    "LayerId": "doras_roads",
    "fields": {
      "featureName": "Example Road",
      "existingClassification": "Connector street",
      "suggestedClassification": "Collector street",
      "comment": "Example feedback",
      "priority": "Medium"
    }
  }
]
```

**Do not return `submittedBy` or any other private field** unless explicitly approved for disclosure. The example omits it intentionally. The map renders the `fields` object using labels from `config.js`, adds the submission date and locates markers from `Latitude` and `Longitude`.

The local server filters GET field values using `showInPopup` from its trusted copy of the field configuration: **only explicit `showInPopup: false` fields are excluded** in the reviewed implementation. This is a permissive default; a production API should use a deliberate, reviewed allowlist, ideally defaulting new fields to private. If the front-end visibility rule is changed, keep the client and backend contract aligned.

**Privacy is broader than form fields:** exact coordinates, timestamps, layer IDs and free-text comments can also identify people or sensitive locations. Decide whether GET should be public at all, whether comments require moderation, and whether coordinates should be generalised or restricted. If the API response is restricted, the browser must be authorised to access it. Hiding fields in popup HTML is not access control.

### 5.4 Demonstration mode

When the feedback service is unavailable, the browser loads `data/sample_feedback.json` and disables POST. The sample JSON should use the **same shape as `GET /feedback`**, with fictional or approved public values only. GitHub Pages and other static hosts cannot execute `server.js`.

The reviewed `app.js` used a hardcoded `data/sample_feedback.json` path in `loadFeedback()`; if that has not yet been changed to `config.demoFile`, update it before relying on a configurable demo filename.

## 6. Storage and data handling

The local server stores feedback in CSV with five columns:

```text
SubmittedAt,Latitude,Longitude,LayerId,FieldsJson
```

`FieldsJson` contains the submitted field ID/value pairs as JSON. This storage format allows form fields to change without altering the CSV columns. The production backend may use SQL Server, Azure storage or another approved data store; **the browser does not depend on CSV**.

Keep private data outside the static document root. Define data classification, access roles, retention, deletion, backup, audit and incident-response procedures before accepting real public submissions. Avoid exposing CSVs through HTTP, Git history, static hosting or file shares.

## 7. Hosting and external dependencies

- Host static assets on an approved HTTPS platform with correct MIME types for HTML, JavaScript, CSS, JSON, GeoJSON and PDFs.
- Confirm script order: Leaflet, Leaflet.markercluster, MapLibre GL and the Leaflet/MapLibre bridge (where required), then `config.js`, then `app.js`. Keep `app.js` at its current end-of-body position or ensure the DOM exists before it runs.
- Basemap tiles and Esri vector styles are fetched from external providers. Review each provider's licence, attribution, access terms, usage limits and organisational network policy.
- Review third-party library versions and licence notices against the actual references in `index.html`; do not assume versions in an older DORAS guide remain current.
- Test any Content Security Policy against the external tile/style/CDN domains actually used, and use appropriate response headers.
- If serving the app and API from different origins, implement a deliberate CORS policy and authentication model. CORS alone is not an anti-abuse or authorisation mechanism.
- If hosted under a subdirectory, test asset URLs, PDF links and API routes from the deployed URL.

## 8. Security and operational responsibilities

**Browser application:**

- Builds the map and feedback form from configuration.
- Performs user-facing validation and displays API errors.
- Uses text nodes for feature/feedback popup values instead of inserting untrusted HTML.
- Displays only fields supplied by the GET API and allowed by popup configuration.
- Falls back to approved demo data when the service is unavailable.

**Production backend / hosting team:**

- Independently enforces field disclosure, validation, permissions and abuse limits.
- Protects stored submissions and any privileged endpoints.
- Sets HTTPS, security headers, appropriate CSP, monitoring and logging.
- Reviews access to precise feedback locations and comments.
- Defines backup, retention, incident handling and maintenance ownership.
- Conducts dependency, licence, accessibility and penetration/security reviews appropriate to the deployment.

A browser-side `showInPopup` setting is a UI choice, not a security boundary. A publicly readable `config.js` can describe intended visibility, but the server must use its own trusted policy rather than accepting a client-supplied list of public fields.

## 9. Updating datasets and layers

Add or change datasets in `layers.json` and their referenced GeoJSON/catalogue files. For example, the DORAS sample maps `ROAD_NAME` and `DORAS_Typology` to logical feedback attributes, but other projects may use different names. See [Layer Configuration Guide](LAYERS_CONFIG_GUIDE.md).

After a data refresh, test:

1. GeoJSON loading, filtering, colours and initial extent.
2. Simple/categorical legends, groups, hover highlighting and guidance PDF links.
3. Search, popup field names and layer visibility controls.
4. Feature-derived feedback field population and classification dropdown options.
5. Feedback marker placement and popup rendering.

Only deploy data and guidance documents that are approved for redistribution.

## 10. Deployment acceptance tests

1. **Clean package:** Deploy to a fresh directory or host; verify every required file loads without depending on the developer's VM or OneDrive paths.
2. **Both basemaps:** Test `basemap: "esri"` and `"osm"`; verify Esri reference labels remain above coloured features and OSM has no residual Esri layers.
3. **Layers:** Check visibility, initial extent, foreground order, legend, search, popups, hover highlighting and guidance links.
4. **Form:** Open from a feature and empty map space; test dynamic text, textarea and multiple select controls, required fields, dragging, Cancel and ×.
5. **Local POST:** Submit a valid record and confirm persistence; reject unknown fields, missing required values, oversized fields, malformed JSON and oversized requests.
6. **Public GET:** Confirm private fields such as `submittedBy` are absent; confirm no direct URL can download private feedback storage.
7. **Demo:** Disable the service and confirm sample markers load, the form remains viewable and submission is disabled.
8. **Production API:** Repeat POST, GET and status tests using the approved backend and final deployment path; check failure responses and access restrictions.
9. **Security:** Review public files, Git history, authentication, rate limits, retention, logging, dependencies, accessibility and licensing.
10. **Operational handover:** Record the hosting owner, API owner, deployment process, monitoring, backups and recovery procedure.

## 11. Before handover

- Verify `config.js`, `layers.json`, `app.js` and `server.js` match the versions actually packaged.
- Confirm `showInPopup` filtering in the local server is tested and document the production field-disclosure policy separately.
- Verify the local static server cannot expose server-only files; prefer a production static root containing only approved assets.
- Confirm all API endpoints and hosting paths with Digital; replace the example `/api/doras/feedback` path where appropriate.
- Confirm rights to redistribute datasets, guidance PDFs, logos, basemap resources and third-party libraries.
- Retain a tested working commit before deployment changes.

**Handover assessment:** Suitable as a configurable application and API-contract reference for Digital review. Not production-security approved until the production backend, hosting controls and data-governance decisions have been implemented and tested.
