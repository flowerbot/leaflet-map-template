/*
 * GENERIC LEAFLET MAP CONFIGURATION
 * Application Configuration
 *
 * Update this file when moving the application
 * between development and production environments.
 *
 * Do not store passwords, API keys or credentials here.
 */

window.MAP_CONFIG = {
  // MAP SETTINGS
  map: {
      defaultCentre: [-28.33, 153.45],
      defaultZoom: 12,
      maxZoom: 19,

      // Options: "esri" or "osm"
      // esri has a separate labels layer, osm doesn't
      basemap: "esri"
      
  },

  // FEEDBACK
  feedbackArea: {
   enabled: true,
   // Use either boundaryFile or bounds to define the feedback area.

     boundaryFile: "data/Tweed_Shire_Boundary.geojson", 
    
    // Rectangle for local testing; use instead of boundaryFile.
    // Comment out boundaryFile above before uncommenting these lines.
    /* bounds: {
       north: -28.30,
       south: -28.36,
       west: 153.42,
       east: 153.50,
     }, */
     // Must be 0; non-zero buffering is not currently supported.
      bufferMeters: 0, 
  },

  // change mode to "api" to send feedback to the API endpoint
  feedback: {
    enabled: true,
    title: "DORAS Feedback",
    visible: true,
    showInLegend: true,
    mode: "local",

    endpoints: {
      local: "/feedback",
      api: "/api/esri/feedback",
    },

    demoFile: "data/sample_feedback.json",

    /*
     * DROPDOWN CONFIGURATION
     *
     * Fields with type: "select" support three option sources:
     *
     * 1. source: "classification"
     *    Uses the classification catalogue associated with the
     *    selected map layer in layers.json.
     *
     *    For feedback opened from empty map space, uses the
     *    classification marked feedbackOptions: true.
     *
     *    No catalogue path is required here.
     *
     * 2. source: "json"
     *    Loads options from an independent JSON file.
     *    Requires:
     *      catalogue  - path to JSON file
     *      valueField - property used as the submitted value
     *      labelField - property displayed to the user
     *      sortField  - optional property for numeric sorting
     *
     * 3. source: "static"
     *    Uses an options array defined directly in config.js.
     *    Options can be strings or objects containing
     *    value and label properties.
     *
     * Multiple dropdown fields are supported.
     * Each dropdown is generated dynamically from its field
     * definition and populated using its configured source.
     */

    form: {
      fields: [
        {
          id: "featureName",
          attribute: "name",
          type: "text",
          label: "Road name",
          source: "feature",
          readOnly: false,
          required: false,
        },
        {
          id: "existingClassification",
          attribute: "classification",
          type: "text",
          label: "Existing typology",
          source: "feature",
          readOnly: true,
        },
        {
          id: "suggestedClassification",
          type: "select",
          label: "Suggested typology",
          source: "classification",
        },
        /*{
                    id: "suggestedClassification",
                    type: "select",
                    label: "Suggested action",
                    source: "json",
                    catalogue: "data/sample_feedback_actions.json",
                    valueField: "Code",
                    labelField: "Description",
                    sortField: "SortOrder"
                },*/
        /* {
                    id: "suggestedClassification",
                    type: "select",
                    label: "Urgency",
                    source: "static",
                    options: [
                        "Low",
                        "Medium",
                        "High"
                    ]
                },*/
        /* {
                    id: "suggestedClassification",
                    type: "select",
                    label: "Priority",
                    source: "static",
                    options: [
                        { value: "1", label: "High" },
                        { value: "2", label: "Medium" },
                        { value: "3", label: "Low" }
                    ]
                }, */
        {
          id: "comment",
          type: "textarea",
          label: "Comment",
          required: true,
        },
        {
          id: "priority",
          type: "select",
          label: "Priority",
          source: "static",
          options: ["Low", "Medium", "High"],
          required: false,
          placeholder: "Select priority",
        },
        {
          id: "submittedBy",
          type: "text",
          label: "Name",
          source: "static",
          readOnly: false,
          placeholder: "Optional",
          showInPopup: false,
        },
      ],

      privacyNotice: "a privacy notice",
    },
  },

  legend: {
    position: "bottomright",
    maxHeight: "75vh",
    maxWidth: "350px",
    collapsible: true,
    collapseBelow: 900
  },
};
