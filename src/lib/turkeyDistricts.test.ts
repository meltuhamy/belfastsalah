import { describe, expect, it } from "vitest";
import { placeAt } from "./nearbyPlace";

// Diyanet's places are at points fitted to its times, not at the districts'
// centres: in Turkey the place is the district's, from its boundary.
describe("placeAt in Turkey", () => {
  it.each([
    // Ferah Mahallesi, Üsküdar: Diyanet lists no Üsküdar, so Istanbul's
    // times; Çekmeköy's point is nearer from a little east of here.
    ["Üsküdar", 41.025, 29.066, "istanbul"],
    ["Üsküdar, a little east", 41.025, 29.09, "istanbul"],
    ["Kadıköy", 40.99, 29.03, "istanbul"],
    ["Çekmeköy", 41.035, 29.18, "diyanet:9539"],
    // Beylikdüzü's fitted point is out in the sea; the district is not.
    ["Beylikdüzü", 40.985, 28.64, "diyanet:9536"],
    ["Konya's Selçuklu, listed on its own", 37.95, 32.5, "diyanet:17871"],
    ["Karadeniz Ereğli, as Diyanet names Zonguldak's Ereğli", 41.28, 31.42, "diyanet:9954"],
  ])("finds %s", async (_, latitude, longitude, id) => {
    const result = await placeAt(latitude, longitude);
    expect(result.kind === "found" && result.place.id).toBe(id);
  });

  it("falls back to the nearest place where no district is drawn", async () => {
    // Gökçeada, an island the boundaries leave out.
    const result = await placeAt(40.19, 25.85);
    expect(result.kind === "found" && result.place.name).toBe("Gökçeada");
  });

  it("leaves places outside Turkey to the nearest", async () => {
    const result = await placeAt(21.54, 39.17);
    expect(result.kind === "found" && result.place.id).toBe("saudi:74");
  });
});
