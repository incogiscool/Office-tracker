import { describe, expect, test } from "bun:test";
import { classifyPresence, distanceMeters, insideOffice, nearestOffice, type OfficeArea } from "./geo";

// Dubai Marina-ish centre; 1e-5 deg of latitude ≈ 1.11 m.
const office: OfficeArea = { id: "a", lat: 25.08, lng: 55.14, radius_m: 150 };
const north = (m: number) => ({ latitude: office.lat + m / 111_195, longitude: office.lng });

describe("distanceMeters", () => {
  test("zero for the same point", () => {
    expect(distanceMeters(north(0), north(0))).toBe(0);
  });
  test("one degree of latitude ≈ 111.2 km", () => {
    const d = distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 });
    expect(Math.abs(d - 111_195)).toBeLessThan(10);
  });
  test("Dubai → Abu Dhabi is about 120 km", () => {
    const d = distanceMeters(
      { latitude: 25.2048, longitude: 55.2708 },
      { latitude: 24.4539, longitude: 54.3773 },
    );
    expect(d).toBeGreaterThan(115_000);
    expect(d).toBeLessThan(125_000);
  });
  test("symmetric", () => {
    const a = north(10);
    const b = { latitude: 25.1, longitude: 55.2 };
    expect(distanceMeters(a, b)).toBeCloseTo(distanceMeters(b, a), 6);
  });
});

describe("insideOffice", () => {
  test("inside, on the edge, outside", () => {
    expect(insideOffice(north(100), office)).toBe(true);
    expect(insideOffice(north(149), office)).toBe(true);
    expect(insideOffice(north(152), office)).toBe(false);
  });
});

describe("nearestOffice", () => {
  test("null for no offices", () => {
    expect(nearestOffice(north(0), [])).toBeNull();
  });
  test("picks the closest", () => {
    const far: OfficeArea = { id: "b", lat: 25.2, lng: 55.3, radius_m: 150 };
    const r = nearestOffice(north(20), [far, office]);
    expect(r?.office.id).toBe("a");
    expect(r!.distance).toBeGreaterThan(19);
    expect(r!.distance).toBeLessThan(21);
  });
});

describe("classifyPresence", () => {
  test("inside with a good fix", () => {
    expect(classifyPresence(north(50), 20, office)).toBe("inside");
  });
  test("near the edge with a blurry fix is unknown", () => {
    expect(classifyPresence(north(180), 65, office)).toBe("unknown");
  });
  test("inside but blurrier than the circle is unknown", () => {
    expect(classifyPresence(north(50), 400, office)).toBe("unknown");
  });
  test("clearly outside", () => {
    expect(classifyPresence(north(400), 30, office)).toBe("outside");
  });
  test("just past the radius is unknown (margin)", () => {
    expect(classifyPresence(north(180), 5, office)).toBe("unknown");
  });
  test("missing accuracy assumes 100 m", () => {
    expect(classifyPresence(north(250), null, office)).toBe("unknown");
    expect(classifyPresence(north(400), undefined, office)).toBe("outside");
  });
});
