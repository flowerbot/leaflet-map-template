const http = require("http");
const fs = require("fs");
const path = require("path");

const vm = require("vm");
const feedbackAreaGeometry = require("./feedback-area.js");

// Start using start-webserver.ps1
// The server address and port are controlled by HOST and PORT.
// Press Ctrl+C to stop the server.

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 3002);

const websiteFolder = __dirname;

function loadFeedbackConfiguration() {
  const configPath = path.join(__dirname, "config.js");
  const configCode = fs.readFileSync(configPath, "utf8");

  const context = {
    window: {},
  };

  vm.runInNewContext(configCode, context, {
    filename: configPath,
    timeout: 1000,
  });

  const mapConfig = context.window.MAP_CONFIG;
  const fields = mapConfig?.feedback?.form?.fields;

  if (!Array.isArray(fields)) {
    throw new Error("Feedback field configuration is missing");
  }

  return {
    fields,
    feedbackArea: mapConfig.feedbackArea,
  };
}

function isWithinDirectory(directory, filePath) {
  const relativePath = path.relative(directory, filePath);

  return (
    relativePath === "" ||
    (relativePath !== ".." &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

function loadFeedbackAreaRestriction(feedbackArea) {
  if (feedbackArea == null) {
    return null;
  }

  if (
    typeof feedbackArea !== "object" ||
    Array.isArray(feedbackArea) ||
    (feedbackArea.enabled !== undefined &&
      typeof feedbackArea.enabled !== "boolean")
  ) {
    throw new Error("Invalid feedbackArea configuration");
  }

  if (feedbackArea.enabled !== true) {
    return null;
  }

  let areaType;

  try {
    areaType = feedbackAreaGeometry.validateFeedbackAreaConfig(feedbackArea);
  } catch (error) {
    throw new Error(
      `Invalid feedbackArea configuration: ${error.message}`,
      { cause: error },
    );
  }

  if (areaType === "bounds") {
    return {
      type: areaType,
      bounds: feedbackArea.bounds,
    };
  }

  const applicationRoot = fs.realpathSync(websiteFolder);
  const configuredPath = path.resolve(
    applicationRoot,
    feedbackArea.boundaryFile,
  );

  if (!isWithinDirectory(applicationRoot, configuredPath)) {
    throw new Error(
      "Invalid feedbackArea configuration: boundaryFile must be inside the application directory",
    );
  }

  let realBoundaryPath;

  try {
    realBoundaryPath = fs.realpathSync(configuredPath);
  } catch (error) {
    throw new Error(
      `Could not resolve feedbackArea boundaryFile "${feedbackArea.boundaryFile}": ${error.message}`,
      { cause: error },
    );
  }

  if (!isWithinDirectory(applicationRoot, realBoundaryPath)) {
    throw new Error(
      "Invalid feedbackArea configuration: boundaryFile resolves outside the application directory",
    );
  }

  try {
    if (!fs.statSync(realBoundaryPath).isFile()) {
      throw new Error("boundaryFile is not a regular file");
    }

    const boundary = JSON.parse(fs.readFileSync(realBoundaryPath, "utf8"));
    feedbackAreaGeometry.validateBoundary(boundary);

    return {
      type: areaType,
      boundary,
    };
  } catch (error) {
    throw new Error(
      `Invalid feedbackArea boundary "${feedbackArea.boundaryFile}": ${error.message}`,
      { cause: error },
    );
  }
}

const feedbackConfiguration = loadFeedbackConfiguration();
const feedbackFieldDefinitions = feedbackConfiguration.fields;
const feedbackAreaRestriction = loadFeedbackAreaRestriction(
  feedbackConfiguration.feedbackArea,
);

const feedbackFile =
  process.env.FEEDBACK_FILE ||
  path.join(__dirname, "local-data", "DORAS_Feedback.csv");

const columns = [
  "SubmittedAt",
  "Latitude",
  "Longitude",
  "LayerId",
  "FieldsJson",
];

// Fields permitted in public feedback API responses.
//
// This list is enforced by the server, not the browser.
// Any field not listed here remains private.
//
// Add field identifiers only after confirming that
// their values are suitable for public disclosure.

const mimeTypes = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
};

function csvValue(value) {
  let text = String(value ?? "");

  // Prevent spreadsheet formula execution
  if (
    /^[\s]*[=+@\t\r]/.test(text) ||
    (/^\s*-/.test(text) && !/^\s*-\d+(\.\d+)?\s*$/.test(text))
  ) {
    text = "'" + text;
  }

  return '"' + text.replace(/"/g, '""') + '"';
}

let writeQueue = Promise.resolve();

async function saveFeedback(feedback) {
  const directory = path.dirname(feedbackFile);

  await fs.promises.mkdir(directory, { recursive: true });

  let needsHeader = false;

  try {
    const stats = await fs.promises.stat(feedbackFile);
    needsHeader = stats.size === 0;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    needsHeader = true;
  }

  const row =
    columns.map((column) => csvValue(feedback[column])).join(",") + "\r\n";

  const header = needsHeader ? columns.join(",") + "\r\n" : "";

  await fs.promises.appendFile(feedbackFile, header + row, "utf8");
}

// Parse CSV, including quoted fields and multiline comments
function parseCSV(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[i + 1] === "\n") i++;

      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }

  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }

  if (rows.length < 2) return [];

  const headers = rows.shift().map((h) => h.replace(/^\uFEFF/, ""));

  return rows.map((values) => {
    const record = {};

    headers.forEach((header, index) => {
      record[header] = values[index] ?? "";
    });

    return record;
  });
}

function filterPublicFields(fields) {
  const allowedFields = new Set(
    feedbackFieldDefinitions
      .filter((field) => field.showInPopup !== false)
      .map((field) => field.id),
  );

  return Object.fromEntries(
    Object.entries(fields).filter(([key]) => allowedFields.has(key)),
  );
}

const server = http.createServer((req, res) => {
  // Check whether the feedback API is available
  if (req.method === "GET" && req.url === "/feedback/status") {
    res.writeHead(200, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });

    res.end(
      JSON.stringify({
        available: true,
      }),
    );

    return;
  }

  // Return saved feedback to the Leaflet map
  if (req.method === "GET" && req.url === "/feedback") {
    fs.readFile(feedbackFile, "utf8", (error, text) => {
      if (error) {
        if (error.code === "ENOENT") {
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
          });
          res.end("[]");
          return;
        }

        console.error("Feedback read error:", error);
        res.writeHead(500);
        res.end("Could not read feedback");
        return;
      }

      const feedback = parseCSV(text).map((record) => {
        let fields = {};

        try {
          const parsed = JSON.parse(record.FieldsJson || "{}");

          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            fields = parsed;
          }
        } catch (error) {
          console.warn("Invalid FieldsJson in feedback record");
        }

        return {
          SubmittedAt: record.SubmittedAt,
          Latitude: record.Latitude,
          Longitude: record.Longitude,
          LayerId: record.LayerId,
          fields: filterPublicFields(fields),
        };
      });

      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });

      res.end(JSON.stringify(feedback));
    });

    return;
  }

  if (req.method === "POST" && req.url === "/feedback") {
    // Maximum feedback request size: 16 KB
    const MAX_BODY_SIZE = 16 * 1024;

    let bodyChunks = [];
    let bodySize = 0;
    let tooLarge = false;

    req.on("data", (chunk) => {
      if (tooLarge) return;

      bodySize += chunk.length;

      if (bodySize > MAX_BODY_SIZE) {
        tooLarge = true;
        bodyChunks = [];

        res.writeHead(413, {
          "Content-Type": "text/plain",
        });

        res.end("Feedback submission exceeds maximum size");
        return;
      }

      bodyChunks.push(chunk);
    });

    req.on("end", async () => {
      if (tooLarge) return;

      let submitted;

      try {
        submitted = JSON.parse(Buffer.concat(bodyChunks).toString("utf8"));
      } catch (error) {
        res.writeHead(400, {
          "Content-Type": "text/plain",
        });

        res.end("Invalid JSON");
        return;
      }

      try {
        const latitude = Number(submitted.latitude);
        const longitude = Number(submitted.longitude);

        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180
        ) {
          res.writeHead(400);
          res.end("Invalid coordinates");
          return;
        }

        const position = [longitude, latitude];
        const feedbackLocationAllowed =
          !feedbackAreaRestriction ||
          (feedbackAreaRestriction.type === "bounds"
            ? feedbackAreaGeometry.containsPointInBounds(
                feedbackAreaRestriction.bounds,
                position,
              )
            : feedbackAreaGeometry.containsPoint(
                feedbackAreaRestriction.boundary,
                position,
              ));

        if (!feedbackLocationAllowed) {
          res.writeHead(400, {
            "Content-Type": "text/plain",
          });
          res.end("Feedback location is outside the permitted area");
          return;
        }

        // Validate the submitted form fields
        const submittedFields = submitted.fields;

        if (
          !submittedFields ||
          typeof submittedFields !== "object" ||
          Array.isArray(submittedFields)
        ) {
          res.writeHead(400);
          res.end("Invalid feedback fields");
          return;
        }

        // Limit the number of fields
        const entries = Object.entries(submittedFields);

        if (entries.length > 50) {
          res.writeHead(400);
          res.end("Too many feedback fields");
          return;
        }

        // Only accept fields defined in config.js.
        // The server loads this configuration independently,
        // so clients cannot invent additional field names.

        const allowedFields = new Set(
          feedbackFieldDefinitions.map((field) => field.id),
        );

        for (const [key] of entries) {
          if (!allowedFields.has(key)) {
            res.writeHead(400);
            res.end("Unknown feedback field: " + key);
            return;
          }
        }

        const fields = {};

        for (const [key, value] of entries) {
          // Only allow simple field identifiers
          if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(key)) {
            res.writeHead(400);
            res.end("Invalid feedback field name");
            return;
          }

          // Only accept text values
          if (typeof value !== "string") {
            res.writeHead(400);
            res.end("Invalid feedback field value");
            return;
          }

          fields[key] = value.slice(0, 5000);
        }

        // Build the generic feedback record
        const feedback = {
          SubmittedAt: new Date().toISOString(),
          Latitude: latitude,
          Longitude: longitude,
          LayerId: String(submitted.layerId ?? "").slice(0, 200),
          FieldsJson: JSON.stringify(fields),
        };

        const pending = writeQueue.then(() => saveFeedback(feedback));

        writeQueue = pending.catch(() => {});

        await pending;

        res.writeHead(200, {
          "Content-Type": "application/json",
        });

        res.end(
          JSON.stringify({
            success: true,
          }),
        );
      } catch (error) {
        console.error("Feedback error:", error);

        res.writeHead(500);
        res.end("Could not save feedback");
      }
    });

    return;
  }

  // Serve existing website files
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405);
    res.end();
    return;
  }

  let requestedPath;

  try {
    requestedPath = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }

  if (requestedPath.includes("\0") || requestedPath.includes("\\")) {
    res.writeHead(400);
    res.end();
    return;
  }

  const filePath = path.resolve(websiteFolder, "." + requestedPath);

  const relative = path.relative(websiteFolder, filePath);

  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    res.writeHead(403);
    res.end();
    return;
  }

  // Prevent direct HTTP access to private feedback storage
  const pathParts = relative.split(path.sep);

  if (pathParts.some((part) => part.toLowerCase() === "local-data")) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (error) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }

    const actualFile = stats.isDirectory()
      ? path.join(filePath, "index.html")
      : filePath;

    const extension = path.extname(actualFile).toLowerCase();

    const stream = fs.createReadStream(actualFile);

    stream.on("error", () => {
      if (!res.headersSent) res.writeHead(404);
      res.end();
    });

    stream.on("open", () => {
      res.writeHead(200, {
        "Content-Type": mimeTypes[extension] || "application/octet-stream",
        "Cache-Control": "no-store",
      });

      if (req.method === "HEAD") {
        stream.destroy();
        res.end();
      } else {
        stream.pipe(res);
      }
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log(`DORAS server running at http://${HOST}:${PORT}`);
  console.log(`Feedback CSV: ${feedbackFile}`);
});
