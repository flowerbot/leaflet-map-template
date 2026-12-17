(function (root, factory) {
  const api = factory();

  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.FeedbackAreaGeometry = api;
  }
})(globalThis, function () {
  const EPSILON = 1e-10;

  function validatePosition(position) {
    if (
      !Array.isArray(position) ||
      position.length < 2 ||
      !Number.isFinite(position[0]) ||
      !Number.isFinite(position[1]) ||
      position[0] < -180 ||
      position[0] > 180 ||
      position[1] < -90 ||
      position[1] > 90
    ) {
      throw new TypeError("Invalid GeoJSON position");
    }
  }

  function pointOnSegment(point, start, end) {
    const dx = end[0] - start[0];
    const dy = end[1] - start[1];
    const cross =
      (point[0] - start[0]) * dy - (point[1] - start[1]) * dx;

    if (Math.abs(cross) > EPSILON * Math.hypot(dx, dy)) {
      return false;
    }

    return (
      point[0] >= Math.min(start[0], end[0]) - EPSILON &&
      point[0] <= Math.max(start[0], end[0]) + EPSILON &&
      point[1] >= Math.min(start[1], end[1]) - EPSILON &&
      point[1] <= Math.max(start[1], end[1]) + EPSILON
    );
  }

  function classifyPointInRing(point, ring) {
    if (!Array.isArray(ring) || ring.length < 4) {
      throw new TypeError("Invalid GeoJSON polygon ring");
    }

    let inside = false;

    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const current = ring[i];
      const previous = ring[j];

      validatePosition(current);
      validatePosition(previous);

      if (pointOnSegment(point, previous, current)) {
        return 0;
      }

      const crossesLatitude =
        (current[1] > point[1]) !== (previous[1] > point[1]);

      if (crossesLatitude) {
        const crossingLongitude =
          current[0] +
          ((point[1] - current[1]) * (previous[0] - current[0])) /
            (previous[1] - current[1]);

        if (point[0] < crossingLongitude) {
          inside = !inside;
        }
      }
    }

    return inside ? 1 : -1;
  }

  function polygonContainsPoint(point, rings) {
    if (!Array.isArray(rings) || rings.length === 0) {
      throw new TypeError("Invalid GeoJSON polygon coordinates");
    }

    const exterior = classifyPointInRing(point, rings[0]);

    if (exterior === -1) {
      return false;
    }

    if (exterior === 0) {
      return true;
    }

    for (const hole of rings.slice(1)) {
      const relation = classifyPointInRing(point, hole);

      if (relation === 1) {
        return false;
      }

      if (relation === 0) {
        return true;
      }
    }

    return true;
  }

  function collectPolygonGeometries(value, geometries) {
    if (!value || typeof value !== "object") {
      throw new TypeError("Invalid GeoJSON boundary");
    }

    if (value.type === "FeatureCollection") {
      if (!Array.isArray(value.features)) {
        throw new TypeError("Invalid GeoJSON FeatureCollection");
      }

      value.features.forEach((feature) =>
        collectPolygonGeometries(feature, geometries),
      );
      return;
    }

    if (value.type === "Feature") {
      if (value.geometry !== null) {
        collectPolygonGeometries(value.geometry, geometries);
      }
      return;
    }

    if (value.type === "GeometryCollection") {
      if (!Array.isArray(value.geometries)) {
        throw new TypeError("Invalid GeoJSON GeometryCollection");
      }

      value.geometries.forEach((geometry) =>
        collectPolygonGeometries(geometry, geometries),
      );
      return;
    }

    if (value.type === "Polygon" || value.type === "MultiPolygon") {
      geometries.push(value);
      return;
    }

    throw new TypeError("Feedback boundary must contain polygon geometry");
  }

  function validatePolygonCoordinates(rings) {
    if (!Array.isArray(rings) || rings.length === 0) {
      throw new TypeError("Invalid GeoJSON polygon coordinates");
    }

    rings.forEach((ring) => {
      if (!Array.isArray(ring) || ring.length < 4) {
        throw new TypeError("Invalid GeoJSON polygon ring");
      }

      ring.forEach(validatePosition);

      const first = ring[0];
      const last = ring[ring.length - 1];

      if (first[0] !== last[0] || first[1] !== last[1]) {
        throw new TypeError("GeoJSON polygon rings must be closed");
      }
    });
  }

  function validateBoundary(geojson) {
    const geometries = [];
    collectPolygonGeometries(geojson, geometries);

    if (geometries.length === 0) {
      throw new TypeError("Feedback boundary contains no polygon geometry");
    }

    geometries.forEach((geometry) => {
      if (geometry.type === "Polygon") {
        validatePolygonCoordinates(geometry.coordinates);
        return;
      }

      if (
        !Array.isArray(geometry.coordinates) ||
        geometry.coordinates.length === 0
      ) {
        throw new TypeError("Invalid GeoJSON MultiPolygon coordinates");
      }

      geometry.coordinates.forEach(validatePolygonCoordinates);
    });

    return true;
  }

  function containsPoint(geojson, position) {
    validatePosition(position);

    const geometries = [];
    collectPolygonGeometries(geojson, geometries);

    if (geometries.length === 0) {
      throw new TypeError("Feedback boundary contains no polygon geometry");
    }

    return geometries.some((geometry) => {
      if (geometry.type === "Polygon") {
        return polygonContainsPoint(position, geometry.coordinates);
      }

      if (
        !Array.isArray(geometry.coordinates) ||
        geometry.coordinates.length === 0
      ) {
        throw new TypeError("Invalid GeoJSON MultiPolygon coordinates");
      }

      return geometry.coordinates.some((polygon) =>
        polygonContainsPoint(position, polygon),
      );
    });
  }

  return { containsPoint, validateBoundary };
});
