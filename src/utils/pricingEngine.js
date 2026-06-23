/**
 * Fare calculation engine for ride booking.
 * Supports surge pricing, vehicle-type pricing, and zone-based overrides.
 */

const BASE_FARES = {
  bike: { base: 20, perKm: 8, perMin: 1.5, minFare: 30 },
  auto: { base: 30, perKm: 12, perMin: 2, minFare: 50 },
  mini_truck: { base: 80, perKm: 20, perMin: 3, minFare: 120 },
  car: { base: 50, perKm: 14, perMin: 2.5, minFare: 80 },
};

const PLATFORM_COMMISSION = 0.15; // 15%

/**
 * Calculate fare for a ride.
 * @param {Object} params
 * @param {number} params.distanceKm
 * @param {number} params.durationMin
 * @param {string} params.vehicleType - bike | auto | mini_truck | car
 * @param {number} params.surgeMultiplier - 1.0 to 3.0
 * @returns {Object} Full fare breakdown
 */
const calculateFare = ({ distanceKm, durationMin, vehicleType = 'bike', surgeMultiplier = 1.0 }) => {
  const rates = BASE_FARES[vehicleType] || BASE_FARES.bike;

  const baseFare = rates.base;
  const distanceFare = distanceKm * rates.perKm;
  const timeFare = durationMin * rates.perMin;
  const subtotal = baseFare + distanceFare + timeFare;
  const surgedSubtotal = subtotal * surgeMultiplier;
  const totalFare = Math.max(surgedSubtotal, rates.minFare);
  const roundedFare = Math.round(totalFare);

  const platformFee = Math.round(roundedFare * PLATFORM_COMMISSION);
  const driverEarnings = roundedFare - platformFee;

  return {
    breakdown: {
      baseFare,
      distanceFare: Math.round(distanceFare),
      timeFare: Math.round(timeFare),
      surgeMultiplier,
      surgeAmount: surgeMultiplier > 1 ? Math.round(surgedSubtotal - subtotal) : 0,
    },
    totalFare: roundedFare,
    platformFee,
    driverEarnings,
    currency: 'INR',
    estimatedDurationMin: Math.round(durationMin),
    estimatedDistanceKm: Math.round(distanceKm * 10) / 10,
  };
};

/**
 * Determine surge multiplier based on demand/supply ratio.
 * In production this would be backed by Redis real-time counters.
 */
const getSurgeMultiplier = ({ activeRiders, availableDrivers, timeOfDay }) => {
  const ratio = activeRiders / Math.max(availableDrivers, 1);
  const hour = new Date().getHours();
  const isPeakHour = (hour >= 8 && hour <= 10) || (hour >= 17 && hour <= 20);

  let multiplier = 1.0;
  if (ratio > 3) multiplier = 2.0;
  else if (ratio > 2) multiplier = 1.5;
  else if (ratio > 1.5) multiplier = 1.25;
  if (isPeakHour && multiplier > 1) multiplier = Math.min(multiplier * 1.1, 3.0);

  return Math.round(multiplier * 10) / 10;
};

/**
 * Calculate delivery fee for order modules.
 */
const calculateDeliveryFee = ({ distanceKm, orderValue, isExpress = false }) => {
  let fee = 0;
  if (distanceKm <= 2) fee = 20;
  else if (distanceKm <= 5) fee = 30;
  else fee = 30 + (distanceKm - 5) * 5;

  if (isExpress) fee *= 2;
  if (orderValue >= 500) fee = Math.max(fee - 20, 0); // Discount for larger orders
  if (orderValue >= 1000) fee = 0; // Free delivery

  return Math.round(fee);
};

module.exports = { calculateFare, getSurgeMultiplier, calculateDeliveryFee };
