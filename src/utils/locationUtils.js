/**
 * Geospatial utilities for driver/delivery proximity queries.
 * Uses MongoDB 2dsphere GeoJSON format: [longitude, latitude].
 */

const EARTH_RADIUS_KM = 6371;

/**
 * Haversine formula to calculate distance between two lat/lng points.
 * Returns distance in kilometers.
 */
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
};

const toRad = (deg) => (deg * Math.PI) / 180;

/**
 * Build a MongoDB $near or $geoWithin query for geospatial lookups.
 * @param {number} lng - Longitude
 * @param {number} lat - Latitude
 * @param {number} radiusKm - Search radius in kilometers
 */
const buildNearQuery = (lng, lat, radiusKm = 5) => ({
  $near: {
    $geometry: { type: 'Point', coordinates: [lng, lat] },
    $maxDistance: radiusKm * 1000, // Convert to meters
  },
});

/**
 * Build a GeoJSON Point for MongoDB storage.
 */
const toGeoPoint = (lng, lat) => ({
  type: 'Point',
  coordinates: [parseFloat(lng), parseFloat(lat)],
});

/**
 * Estimate travel time in minutes based on distance and vehicle type.
 */
const estimateTravelTime = (distanceKm, vehicleType = 'bike') => {
  const speeds = { bike: 25, auto: 20, mini_truck: 15, car: 30 };
  const avgSpeed = speeds[vehicleType] || 25;
  return Math.ceil((distanceKm / avgSpeed) * 60);
};

/**
 * Check if a coordinate is within a polygonal geofence.
 * Uses ray-casting algorithm.
 */
const isInsideGeofence = (point, polygon) => {
  const [x, y] = point;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
};

module.exports = {
  calculateDistance,
  buildNearQuery,
  toGeoPoint,
  estimateTravelTime,
  isInsideGeofence,
};
