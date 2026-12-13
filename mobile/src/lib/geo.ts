// Pure geometry for the on-device office check. Coordinates never leave the phone.

export interface LatLng {
  latitude: number;
  longitude: number;
}

export interface OfficeArea {
  id: string;
  lat: number;
  lng: number;
  radius_m: number;
}

export type Presence = "inside" | "outside" | "unknown";

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in metres. */
export function distanceMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

const centre = (o: OfficeArea): LatLng => ({ latitude: o.lat, longitude: o.lng });

export function distanceToOffice(coords: LatLng, office: OfficeArea): number {
  return distanceMeters(coords, centre(office));
}

/** Plain check: is the point within the office circle? */
export function insideOffice(coords: LatLng, office: OfficeArea): boolean {
  return distanceToOffice(coords, office) <= office.radius_m;
}

/** Closest office and its distance, or null when there are none. */
export function nearestOffice<T extends OfficeArea>(
  coords: LatLng,
  offices: readonly T[],
): { office: T; distance: number } | null {
  let best: { office: T; distance: number } | null = null;
  for (const office of offices) {
    const distance = distanceToOffice(coords, office);
    if (!best || distance < best.distance) best = { office, distance };
  }
  return best;
}

/** Minimum margin outside the circle before a one-shot fix counts as "outside". */
export const OUTSIDE_MARGIN_M = 50;

/**
 * Classify a one-shot position fix against an office, allowing for its accuracy
 * (metres; null = assume 100 m). Outside needs the whole error circle to clear the
 * radius plus a margin; anything in between is "unknown", so a noisy reading never
 * clocks anyone in or out.
 */
export function classifyPresence(
  coords: LatLng,
  accuracy: number | null | undefined,
  office: OfficeArea,
): Presence {
  const d = distanceToOffice(coords, office);
  const acc = accuracy != null && Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : 100;
  // Centre of the fix inside the circle, and the fix no blurrier than the circle itself.
  if (d <= office.radius_m && acc <= office.radius_m) return "inside";
  if (d - acc > office.radius_m + OUTSIDE_MARGIN_M) return "outside";
  return "unknown";
}
