## Generic Leaflet Application

A reusable Leaflet mapping application developed from the DORAS Road Classification Review map. The application uses configuration files to support different mapping projects without modifying core JavaScript.

**[Live Demo](https://flowerbot.github.io/leaflet-map-template/)**

This repository is also a GitHub template. Select **Use this template**
to create your own mapping application.

### Key Features

- **Configurable GeoJSON layers:** Multiple layers with independent styling, visibility, filtering and drawing order.
- **Classification and legends:** Simple and categorical styling, configurable, collapsible and draggable legends, classification catalogues and PDF guidance links.
- **Feature interactions:** Configurable search, popups, legend highlighting and feedback actions.
- **Dynamic feedback forms:** Automatically generated from `config.js`, supporting text fields, textareas and dropdowns.
- **Flexible dropdowns:** Options sourced from classification catalogues, independent JSON files or static lists.
- **Form configuration:** Custom labels, required fields, placeholders, read-only fields and optional privacy notices.
- **Generic feedback storage:** Node.js API stores arbitrary form responses as JSON within CSV records.
- **Feedback mapping:** Submitted feedback appears as map markers with dynamically generated popups and configurable field visibility.
- **Configurable basemaps:** Esri Light Gray Canvas with reference labels
  or OpenStreetMap, selected through `config.js`.
- **Layer-aware legend highlighting:** Supports multiple classified layers
  without conflicts between identical category names.


### Feedback-area restriction (`config.js`)

`feedbackArea` is an optional top-level setting in `config.js`, alongside `feedback` and `legend`. It is independent of layer visibility, map extent and zoom. This focused example shows the setting; merge it into the existing `window.MAP_CONFIG` object rather than replacing the rest of the configuration.

```javascript
window.MAP_CONFIG = {
  feedbackArea: {
    enabled: true,
    boundaryFile: "data/Tweed_Shire_Boundary.geojson",
    bufferMeters: 0,
  },
};
```

Use either `boundaryFile` for a polygon GeoJSON file or `bounds` for a rectangular north/south/east/west extent. Configure exactly one. With `enabled: true`, the browser and local Node.js server enforce the selected area; rectangle edges are included. Currently, only `bufferMeters: 0` is supported. Omit `feedbackArea` or set `enabled: false` to disable the restriction. A production API must enforce the same rule server-side; browser validation alone can be bypassed. See the [Layer Configuration Guide](LAYERS_CONFIG_GUIDE.md) for the bounds format and limitations.

### Legend controls

The toolbar can hide or show the overall legend and restore its default layout. When enabled for a layer, its title and categorical legend groups can be collapsed independently. The overall state is saved in browser `localStorage`; individual layer and group states are saved when that layer is configured to remember them. **Restore defaults** expands the current legend and clears its saved collapse preferences without changing map settings.

Legend controls are configurable. See the [Layer Configuration Guide](LAYERS_CONFIG_GUIDE.md) for details.

### Configuration

### Application Files

| File | Purpose |
|------|---------|
| `index.html` | HTML structure and application interface |
| `styles.css` | Application styling, including basemap-specific styles |
| `app.js` | Leaflet mapping, layers, legends, search and feedback functionality |
| `feedback-area.js` | Shared GeoJSON point-in-polygon validation for browser and server |
| `config.js` | Application settings, basemap selection and feedback form definitions |
| `layers.json` | GeoJSON sources, styling, classifications, legends and interactions |
| `server.js` | Local Node.js feedback service for development and testing |
| `data/` | GeoJSON datasets, classification catalogues and sample feedback |

### Documentation

- [Deployment Guide](DEPLOYMENT_README.md)  
  Hosting requirements, production API integration and deployment considerations.

- [Layer Configuration Guide](LAYERS_CONFIG_GUIDE.md)  
  Adding GeoJSON layers, configuring styles, classifications, legends,
  popups, search and feedback attribute mappings.



### Setup and Installation

#### Requirements

- A modern web browser (Edge, Chrome or Firefox).
- The application files, including `index.html`, `app.js`, `feedback-area.js`, `styles.css`, `config.js`, `layers.json` and the required data files.
- Node.js if running the included local development server. Not required for static hosting.
- A compatible backend API and secure storage if collecting feedback in a production environment. See the [Deployment Guide](DEPLOYMENT_README.md).

#### 1. Get the application

This repository is available as a GitHub template.

Select **Use this template** to create your own repository, or clone the existing repository:

```bash
git clone https://github.com/flowerbot/leaflet-map-template.git
```

A working demonstration is available through [GitHub Pages](https://flowerbot.github.io/leaflet-map-template/).

The demonstration uses the included DORAS example data. Feedback can be viewed, but submissions are disabled because GitHub Pages does not provide a feedback backend.

#### 2. Configure the application

Edit `config.js` to configure:

- Default map centre and zoom
- Basemap selection (`"esri"` or `"osm"`)
- Feedback form fields, labels and dropdowns
- Feedback service mode and endpoints
- Optional privacy notices

Edit `layers.json` to configure:

- GeoJSON data sources
- Layer visibility, filtering and styling
- Classification catalogues
- Legends and guidance documents
- Searchable attributes
- Feature popups and interactions
- Feedback attribute mappings

Ensure all referenced GeoJSON, JSON, PDF and other assets exist at their configured paths.

See the [Layer Configuration Guide](LAYERS_CONFIG_GUIDE.md) for detailed instructions and examples.

#### 3. Run the application

**Option A: Local development**

Open a terminal in the application directory and run:

```bash
node server.js
```

The included Node.js server uses port `3002` by default.

Open:

http://localhost:3002/

Alternatively, use the included PowerShell startup script to configure the server and feedback storage location.

The local server supports feedback submission, CSV storage and retrieval.

**Option B: Static hosting**

The application can be hosted using GitHub Pages or another static web server.

Static hosting supports the map, configured layers, legends, search and demonstration feedback without requiring Node.js.

When no feedback API is available, the application uses the configured demonstration feedback file and disables submissions.

**Option C: Production deployment**

To collect live feedback in production, configure the application to communicate with a compatible backend API.

The backend must provide feedback availability, submission and retrieval endpoints, together with appropriate validation, security and storage controls.

The included `server.js` is intended for local development and testing. A production deployment may use a different backend technology.

See the [Deployment Guide](DEPLOYMENT_README.md) for the API contract and production requirements.

#### 4. Check the application

After starting or deploying the application, confirm that:

- The selected Esri or OpenStreetMap basemap loads correctly.
- Configured GeoJSON layers appear with the expected styling.
- Legends, classification groups and guidance links work.
- The overall legend, layer titles and categorical groups collapse and restore as expected.
- Feature search, popups and legend highlighting work.
- The feedback form opens and populates configured feature attributes.
- Feedback submissions are saved when a compatible service is available.
- Demonstration feedback appears when the service is unavailable.
- Submission is disabled in demonstration mode.

Use the browser developer console (F12) to investigate loading or JavaScript errors.

A hard refresh (Ctrl + Shift + R) may be necessary after changing application files.

### Feedback Service

The application supports a local Node.js feedback service and a configurable API endpoint.

Example configuration in `config.js`:

```javascript
window.MAP_CONFIG.feedback = {
    enabled: true,
    mode: "local",

    endpoints: {
        local: "/feedback",
        api: "/api/doras/feedback"
    },

    demoFile: "data/sample_feedback.json"
};
```

#### Feedback validation and privacy

The local Node.js server validates submitted feedback against the
field definitions in `config.js`.

Validation includes:

- Permitted field identifiers
- Required fields
- Maximum field lengths
- Geographic coordinate ranges
- Request size limits
- JSON request structure

Feedback records retain all submitted fields in storage.

The public `GET /feedback` endpoint excludes fields configured with
`showInPopup: false`.

The server loads its own trusted field configuration rather than
accepting visibility settings from the browser.

These controls are implemented in the local development server.
Any replacement production API must independently enforce equivalent
validation and privacy rules.

#### Local feedback mode

When the local feedback service is available:

- `GET /feedback/status` checks service availability.
- `POST /feedback` saves submitted feedback.
- `GET /feedback` retrieves saved feedback for display on the map.


The `FieldsJson` column contains the configured form responses as JSON.

Adding or removing feedback form fields does not require changing the CSV structure.

#### Demo mode

If the feedback service is unavailable, the application displays demonstration feedback from the configured sample file.

Feedback submission is disabled in demo mode.

### Static Hosting

The mapping application can be hosted as static files, including through GitHub Pages.

However, static hosting cannot run the Node.js feedback service.

For production feedback collection, configure the application to communicate with an appropriate API or backend service.

The local Node.js server is intended for development and testing.

### Development Notes

- Changes to `config.js`, `layers.json`, HTML and CSS normally require only a browser refresh.
- Changes to the Node.js server require restarting the server.
- Use Ctrl + Shift + R to force a browser refresh if changes are not appearing.
- Preserve a working version before making significant changes.
- Do not publish actual feedback CSV files, credentials or other sensitive information to the public repository.
- The local feedback API filters public responses using the configured `showInPopup` settings.
- Production APIs must implement their own server-side validation and privacy controls.


### Feedback Storage

Feedback is stored using a consistent five-column CSV structure:

`SubmittedAt, Latitude, Longitude, LayerId, FieldsJson`

The `FieldsJson` column accommodates changes to feedback forms without modifying the CSV schema.

### Current Status

The application has been developed and tested using DORAS road
classification data.

Implemented functionality includes:

- Configurable Esri and OpenStreetMap basemaps
- Multiple GeoJSON layers
- Simple and categorical styling
- Classification catalogues and responsive, collapsible and draggable legends
- Layer-aware legend highlighting
- Configurable feature search and popups
- Dynamic feedback forms supporting multiple dropdowns
- Configurable feature attribute mappings
- Local feedback submission and CSV storage
- Server-side field validation and privacy filtering
- Demonstration feedback for static hosting
- Separate HTML, CSS and JavaScript files

The application is being prepared for reuse with other mapping datasets.

### Remaining Development

- **Genericity testing:** Test with a second, unrelated classified
  GeoJSON dataset to verify multiple layer configurations.

- **Responsive design:** Further test legend, search and feedback
  interfaces on tablets and smaller devices.

- **Production API*** Implement and test an approved backend for
  feedback collection, validation and storage.

- **Security:** Complete a production security review, including
  static-file access, authentication and private data handling.