import { describe, expect, it } from "vitest";
import { nearestPlaceTo } from "./nearbyPlace";

describe("nearestPlaceTo", () => {
  it.each([
    ["London", 51.52, -0.1, "london"],
    ["Belfast", 54.6, -5.93, "belfast"],
    [
      "Istanbul, Diyanet's place being the timetable's",
      41.01,
      28.97,
      "istanbul",
    ],
    ["Jeddah", 21.54, 39.17, "saudi:74"],
    ["Manchester, calculated", 53.48, -2.24, "uk:2643123"],
    ["Lisburn, outside Belfast", 54.52, -6.04, "uk:2644411"],
    [
      "Croydon, London's though a calculated town is nearer",
      51.3762,
      -0.0982,
      "london",
    ],
    ["Romford, London's", 51.575, 0.183, "london"],
    ["Uxbridge, London's", 51.546, -0.479, "london"],
    ["Watford, inside the M25", 51.656, -0.396, "london"],
    ["Staines, inside the M25", 51.433, -0.506, "london"],
    ["Potters Bar, just outside it", 51.698, -0.183, "uk:2639970"],
    ["St Albans, outside it", 51.75, -0.34, "uk:2638867"],
    ["Kuala Lumpur", 3.14, 101.69, "malaysia:1735161"],
    ["Colombo", 6.93, 79.85, "srilanka:1248991"],
    ["Padiyatalawa, in Badulla's ACJU zone", 7.4, 81.24, "srilanka:1232408"],
    ["Singapore", 1.29, 103.85, "singapore:1880252"],
    ["Manama", 26.2235, 50.586, "bahrain:290340"],
    ["Dhaka", 23.7104, 90.4074, "bangladesh:1185241"],
    ["Tashkent", 41.2995, 69.2401, "uzbekistan:1512569"],
    ["Gilgit, calculated", 35.92, 74.31, "pakistan:1178338"],
    ["New Delhi, calculated", 28.6139, 77.209, "india:1261481"],
    ["Kozhikode", 11.2588, 75.7804, "kerala:1265873"],
  ])("finds %s", (_, latitude, longitude, id) => {
    const result = nearestPlaceTo(latitude, longitude, null);
    expect(result.kind).toBe("found");
    expect(result.kind === "found" && result.place.id).toBe(id);
  });

  it.each([
    // More than 100 km from any place before prayer-places 4.4.6-fork.13.
    ["Phulbani, in Odisha's interior", 20.47, 84.23, "india:1259756"],
    // Nearer Pakistan's places than India's before.
    ["Uri, on the Line of Control", 34.08, 74.05, "india:1253694"],
  ])(
    "finds an Indian place for %s on an Indian phone",
    (_, latitude, longitude, id) => {
      const result = nearestPlaceTo(latitude, longitude, "Asia/Kolkata");
      expect(result.kind === "found" && result.place.id).toBe(id);
    }
  );

  it("calculates at the phone's own point in Nigeria, which has no list of places", () => {
    const result = nearestPlaceTo(12.0022, 8.592, "Africa/Lagos");
    expect(result.kind === "found" && result.place.id).toBe(
      "nigeria:12.00,8.59"
    );
    expect(result.kind === "found" && result.place.name).toBe("Nigeria");
    // Across the border in Benin, on Benin's clock: Benin's own fallback, not Nigeria.
    const cotonou = nearestPlaceTo(6.37, 2.42, "Africa/Porto-Novo");
    expect(cotonou.kind === "found" && cotonou.place.authority).toBe(
      "world-bj"
    );
  });

  it("calculates at the phone's own point in Iran, far from its provincial capitals", () => {
    const result = nearestPlaceTo(25.29, 60.64, "Asia/Tehran");
    expect(result.kind === "found" && result.place.id).toBe(
      "tehran:25.29,60.64"
    );
    // Near a capital, its Official times win.
    const tehran = nearestPlaceTo(35.7, 51.4, "Asia/Tehran");
    expect(tehran.kind === "found" && tehran.place.authority).toBe("tehran");
  });

  it.each([
    [
      "Shiyeli, Kazakhstan",
      44.17,
      66.75,
      "Asia/Qyzylorda",
      "kazakhstan:44.17,66.75",
    ],
    ["Sarandë, Albania", 39.88, 20.0, "Europe/Tirane", "albania:39.88,20.00"],
    ["Lerwick, Shetland", 60.15, -1.15, "Europe/London", "uk:60.15,-1.15"],
  ])(
    "calculates at the phone's own point in %s, far from any place",
    (_, latitude, longitude, timeZone, id) => {
      const result = nearestPlaceTo(latitude, longitude, timeZone);
      expect(result.kind === "found" && result.place.id).toBe(id);
    }
  );

  it("calculates at the phone's own point in Ethiopia, which has no list of places", () => {
    const result = nearestPlaceTo(9.03, 38.74, "Africa/Addis_Ababa");
    expect(result.kind === "found" && result.place.id).toBe(
      "ethiopia:9.03,38.74"
    );
    expect(result.kind === "found" && result.place.name).toBe("Ethiopia");
    // Across the border in Kenya, on Kenya's clock: no Ethiopian place.
    const moyale = nearestPlaceTo(3.52, 39.05, "Africa/Nairobi");
    expect(moyale.kind === "found" && moyale.place.authority).toBe("world-ke");
  });

  it("keeps Kosovo's Takvim in Kosovo, which shares Serbia's clock, and calculates in Serbia beyond", () => {
    const prishtina = nearestPlaceTo(42.67, 21.17, "Europe/Belgrade");
    expect(prishtina.kind === "found" && prishtina.place.id).toBe(
      "kosovo:786714"
    );
    const belgrade = nearestPlaceTo(44.82, 20.46, "Europe/Belgrade");
    expect(belgrade.kind === "found" && belgrade.place.authority).toBe(
      "world-rs"
    );
    // Rozaje, over the border in Montenegro, is the Islamic Community of Bosnia and Herzegovina's.
    const rozaje = nearestPlaceTo(42.84, 20.17, "Europe/Podgorica");
    expect(rozaje.kind === "found" && rozaje.place.authority).toBe("bosnia");
  });

  it("calculates at the phone's own point in Sudan, including near Egypt's border", () => {
    const khartoum = nearestPlaceTo(15.5, 32.56, "Africa/Khartoum");
    expect(khartoum.kind === "found" && khartoum.place.id).toBe(
      "sudan:15.50,32.56"
    );
    expect(khartoum.kind === "found" && khartoum.place.name).toBe("Sudan");
    // Northern border (~87 km south of Egypt's Tushka): Africa/Khartoum gets Sudan, Africa/Cairo gets Egypt.
    const borderSudan = nearestPlaceTo(22.0, 31.4, "Africa/Khartoum");
    expect(borderSudan.kind === "found" && borderSudan.place.id).toBe(
      "sudan:22.00,31.40"
    );
    const borderEgypt = nearestPlaceTo(22.0, 31.4, "Africa/Cairo");
    expect(borderEgypt.kind === "found" && borderEgypt.place.authority).toBe(
      "egypt"
    );
    // Hala'ib: clock decides which country's authority applies.
    const halaibSudan = nearestPlaceTo(22.215, 36.6507, "Africa/Khartoum");
    expect(halaibSudan.kind === "found" && halaibSudan.place.id).toBe(
      "sudan:22.22,36.65"
    );
    const halaibEgypt = nearestPlaceTo(22.215, 36.6507, "Africa/Cairo");
    expect(halaibEgypt.kind === "found" && halaibEgypt.place.authority).toBe(
      "egypt"
    );
  });

  it("calculates at the phone's own point in Iraq, including near Kuwait and Iran borders", () => {
    const baghdad = nearestPlaceTo(33.32, 44.37, "Asia/Baghdad");
    expect(baghdad.kind === "found" && baghdad.place.id).toBe(
      "iraq:33.32,44.37"
    );
    expect(baghdad.kind === "found" && baghdad.place.name).toBe("Iraq");
    // Safwan near Kuwait (~85 km from Kuwait City): Asia/Baghdad gets Iraq, Asia/Kuwait gets Kuwait.
    const safwanIraq = nearestPlaceTo(30.12, 47.72, "Asia/Baghdad");
    expect(safwanIraq.kind === "found" && safwanIraq.place.id).toBe(
      "iraq:30.12,47.72"
    );
    const kuwaitCity = nearestPlaceTo(29.33, 48.01, "Asia/Kuwait");
    expect(kuwaitCity.kind === "found" && kuwaitCity.place.authority).toBe(
      "kuwait"
    );
    // Eastern Iraq near Iran's Ilam/Ahvaz: Asia/Baghdad stays on Iraq.
    const eastIraq = nearestPlaceTo(33.0, 46.0, "Asia/Baghdad");
    expect(eastIraq.kind === "found" && eastIraq.place.id).toBe(
      "iraq:33.00,46.00"
    );
  });

  it("finds Yemen's six cities, and calculates at the phone's own point beyond them", () => {
    const aden = nearestPlaceTo(12.8, 45.03, "Asia/Aden");
    expect(aden.kind === "found" && aden.place.id).toBe("yemen:1");
    expect(aden.kind === "found" && aden.place.name).toBe("Aden");
    const sanaa = nearestPlaceTo(15.35, 44.21, "Asia/Aden");
    expect(sanaa.kind === "found" && sanaa.place.id).toBe("yemen:15.35,44.21");
    expect(sanaa.kind === "found" && sanaa.place.name).toBe("Yemen");
    // Haradh, by the Saudi border: the clock decides which country's times apply.
    const haradh = nearestPlaceTo(16.41, 43.06, "Asia/Aden");
    expect(haradh.kind === "found" && haradh.place.id).toBe(
      "yemen:16.41,43.06"
    );
    const jazan = nearestPlaceTo(16.89, 42.55, "Asia/Riyadh");
    expect(jazan.kind === "found" && jazan.place.authority).toBe("saudi");
    const salalah = nearestPlaceTo(17.02, 54.09, "Asia/Muscat");
    expect(salalah.kind === "found" && salalah.place.authority).toBe("oman");
  });

  it("calculates at the phone's own point in Niger, by its own clock near Nigeria", () => {
    const niamey = nearestPlaceTo(13.51, 2.11, "Africa/Niamey");
    expect(niamey.kind === "found" && niamey.place.id).toBe("niger:13.51,2.11");
    expect(niamey.kind === "found" && niamey.place.name).toBe("Niger");
    // Maradi, about 40 km from Nigeria: the clock decides which country's method applies.
    const maradi = nearestPlaceTo(13.5, 7.1, "Africa/Niamey");
    expect(maradi.kind === "found" && maradi.place.authority).toBe("niger");
    const katsina = nearestPlaceTo(12.99, 7.6, "Africa/Lagos");
    expect(katsina.kind === "found" && katsina.place.authority).toBe("nigeria");
  });

  it("calculates at the phone's own point in Afghanistan, by its own clock near its neighbours", () => {
    const kabul = nearestPlaceTo(34.56, 69.21, "Asia/Kabul");
    expect(kabul.kind === "found" && kabul.place.id).toBe(
      "afghanistan:34.56,69.21"
    );
    expect(kabul.kind === "found" && kabul.place.name).toBe("Afghanistan");
    // Torkham, on the Khyber Pass, and Hairatan, over the river from Termez: the clock decides.
    const torkham = nearestPlaceTo(34.12, 71.09, "Asia/Kabul");
    expect(torkham.kind === "found" && torkham.place.authority).toBe(
      "afghanistan"
    );
    const peshawar = nearestPlaceTo(34.01, 71.58, "Asia/Karachi");
    expect(peshawar.kind === "found" && peshawar.place.country).toBe("PK");
    const hairatan = nearestPlaceTo(37.22, 67.42, "Asia/Kabul");
    expect(hairatan.kind === "found" && hairatan.place.authority).toBe(
      "afghanistan"
    );
  });

  it("calculates at the phone's own point in China, on either of its clocks", () => {
    const beijing = nearestPlaceTo(39.9, 116.41, "Asia/Shanghai");
    expect(beijing.kind === "found" && beijing.place.id).toBe(
      "china:39.90,116.41"
    );
    expect(beijing.kind === "found" && beijing.place.name).toBe("China");
    const kashgar = nearestPlaceTo(39.47, 75.99, "Asia/Urumqi");
    expect(kashgar.kind === "found" && kashgar.place.authority).toBe("china");
    // Over the border the neighbours' clocks keep their own places: Almaty, and Hong Kong's own clock.
    const almaty = nearestPlaceTo(43.24, 76.89, "Asia/Almaty");
    expect(almaty.kind === "found" && almaty.place.country).toBe("KZ");
    const hongKong = nearestPlaceTo(22.32, 114.17, "Asia/Hong_Kong");
    expect(hongKong.kind === "found" && hongKong.place.authority).not.toBe(
      "china"
    );
  });

  it("calculates at the phone's own point in Syria, and keeps it near its neighbours' places", () => {
    const damascus = nearestPlaceTo(33.51, 36.28, "Asia/Damascus");
    expect(damascus.kind === "found" && damascus.place.id).toBe(
      "syria:33.51,36.28"
    );
    expect(damascus.kind === "found" && damascus.place.name).toBe("Syria");
    // Daraa is close to Jordan's places and Azaz to Turkey's: the Syrian clock keeps Syria.
    const daraa = nearestPlaceTo(32.62, 36.1, "Asia/Damascus");
    expect(daraa.kind === "found" && daraa.place.authority).toBe("syria");
    const azaz = nearestPlaceTo(36.59, 37.04, "Asia/Damascus");
    expect(azaz.kind === "found" && azaz.place.authority).toBe("syria");
    const irbid = nearestPlaceTo(32.56, 35.85, "Asia/Amman");
    expect(irbid.kind === "found" && irbid.place.country).toBe("JO");
  });

  it("calculates at the phone's own point in Tanzania, by its own clock", () => {
    const dar = nearestPlaceTo(-6.79, 39.21, "Africa/Dar_es_Salaam");
    expect(dar.kind === "found" && dar.place.id).toBe("tanzania:-6.79,39.21");
    expect(dar.kind === "found" && dar.place.name).toBe("Tanzania");
    const zanzibar = nearestPlaceTo(-6.16, 39.19, "Africa/Dar_es_Salaam");
    expect(zanzibar.kind === "found" && zanzibar.place.authority).toBe(
      "tanzania"
    );
    // Over the border at Namanga, Kenya's clock: never Tanzania.
    const namanga = nearestPlaceTo(-2.54, 36.8, "Africa/Nairobi");
    expect(namanga.kind === "found" && namanga.place.authority).toBe(
      "world-ke"
    );
  });

  it("calculates at the phone's own point in Mali, by its own clock", () => {
    const bamako = nearestPlaceTo(12.64, -8.0, "Africa/Bamako");
    expect(bamako.kind === "found" && bamako.place.id).toBe("mali:12.64,-8.00");
    expect(bamako.kind === "found" && bamako.place.name).toBe("Mali");
    // Ansongo, near Niger: Mali's clock keeps Mali; over the border on Niger's clock, Niger.
    const ansongo = nearestPlaceTo(15.66, 0.5, "Africa/Bamako");
    expect(ansongo.kind === "found" && ansongo.place.authority).toBe("mali");
    const ayorou = nearestPlaceTo(14.73, 0.92, "Africa/Niamey");
    expect(ayorou.kind === "found" && ayorou.place.authority).toBe("niger");
  });

  it("calculates at the phone's own point in Senegal, and leaves the Gambia to its own clock", () => {
    const dakar = nearestPlaceTo(14.69, -17.45, "Africa/Dakar");
    expect(dakar.kind === "found" && dakar.place.id).toBe(
      "senegal:14.69,-17.45"
    );
    expect(dakar.kind === "found" && dakar.place.name).toBe("Senegal");
    const ziguinchor = nearestPlaceTo(12.58, -16.27, "Africa/Dakar");
    expect(ziguinchor.kind === "found" && ziguinchor.place.authority).toBe(
      "senegal"
    );
    const banjul = nearestPlaceTo(13.45, -16.58, "Africa/Banjul");
    expect(banjul.kind === "found" && banjul.place.authority).not.toBe(
      "senegal"
    );
  });

  it("calculates at the phone's own point in Russia, with Tatarstan's own method in Tatarstan", () => {
    const kazan = nearestPlaceTo(55.79, 49.12, "Europe/Moscow");
    expect(kazan.kind === "found" && kazan.place.id).toBe(
      "tatarstan:55.79,49.12"
    );
    expect(kazan.kind === "found" && kazan.place.name).toBe("Tatarstan");
    const moscow = nearestPlaceTo(55.76, 37.62, "Europe/Moscow");
    expect(moscow.kind === "found" && moscow.place.id).toBe(
      "russia:55.76,37.62"
    );
    const vladivostok = nearestPlaceTo(43.12, 131.89, "Asia/Vladivostok");
    expect(vladivostok.kind === "found" && vladivostok.place.authority).toBe(
      "russia"
    );
    expect(vladivostok.kind === "found" && vladivostok.place.timeZone).toBe(
      "Asia/Vladivostok"
    );
    const makhachkala = nearestPlaceTo(42.98, 47.5, "Europe/Moscow");
    expect(makhachkala.kind === "found" && makhachkala.place.id).toBe(
      "dagestan:42.98,47.50"
    );
  });

  it("calculates at the phone's own point in Somalia, Burkina Faso, Côte d'Ivoire and Guinea", () => {
    for (const [lat, lon, tz, id, name] of [
      [2.05, 45.32, "Africa/Mogadishu", "somalia:2.05,45.32", "Somalia"],
      [
        12.37,
        -1.52,
        "Africa/Ouagadougou",
        "burkinafaso:12.37,-1.52",
        "Burkina Faso",
      ],
      [
        5.34,
        -4.03,
        "Africa/Abidjan",
        "cotedivoire:5.34,-4.03",
        "Côte d'Ivoire",
      ],
      [9.54, -13.68, "Africa/Conakry", "guinea:9.54,-13.68", "Guinea"],
    ] as const) {
      const found = nearestPlaceTo(lat, lon, tz);
      expect(found.kind === "found" && found.place.id).toBe(id);
      expect(found.kind === "found" && found.place.name).toBe(name);
    }
    // Accra keeps Ghana's own clock, so it is not Côte d'Ivoire's.
    const accra = nearestPlaceTo(5.6, -0.19, "Africa/Accra");
    expect(accra.kind === "found" && accra.place.authority).not.toBe(
      "cotedivoire"
    );
  });

  it("calculates at the phone's own point in Libya, Azerbaijan and Tajikistan", () => {
    for (const [lat, lon, tz, id] of [
      [32.89, 13.19, "Africa/Tripoli", "libya:32.89,13.19"],
      [40.38, 49.89, "Asia/Baku", "azerbaijan:40.38,49.89"],
      [39.21, 45.41, "Asia/Baku", "azerbaijan:39.21,45.41"],
      [38.56, 68.79, "Asia/Dushanbe", "tajikistan:38.56,68.79"],
      [42.87, 74.59, "Asia/Bishkek", "kyrgyzstan:42.87,74.59"],
      [12.13, 15.05, "Africa/Ndjamena", "chad:12.13,15.05"],
      [14.6, 120.98, "Asia/Manila", "philippines:14.60,120.98"],
      [8.48, -13.23, "Africa/Freetown", "sierraleone:8.48,-13.23"],
      [18.09, -15.98, "Africa/Nouakchott", "mauritania:18.09,-15.98"],
      [13.45, -16.58, "Africa/Banjul", "gambia:13.45,-16.58"],
      [37.95, 58.38, "Asia/Ashgabat", "turkmenistan:37.95,58.38"],
      [48.86, 2.35, "Europe/Paris", "france:48.86,2.35"],
      [45.76, 4.84, "Europe/Paris", "lyon:45.76,4.84"],
    ] as const) {
      const found = nearestPlaceTo(lat, lon, tz);
      expect(found.kind === "found" && found.place.id).toBe(id);
    }
    // Tabriz keeps Iran's own clock.
    const tabriz = nearestPlaceTo(38.08, 46.29, "Asia/Tehran");
    expect(tabriz.kind === "found" && tabriz.place.authority).not.toBe(
      "azerbaijan"
    );
  });

  it("keeps Jerusalem's own table near it, and calculates the rest of Palestine at the phone's point", () => {
    for (const [lat, lon, tz, id] of [
      [31.78, 35.23, "Asia/Hebron", "jordan:33"], // Jerusalem
      [31.9, 35.2, "Asia/Hebron", "jordan:33"], // Ramallah, 14 km away
      [31.53, 35.1, "Asia/Hebron", "palestine:31.53,35.10"], // Hebron
      [32.22, 35.26, "Asia/Hebron", "palestine:32.22,35.26"], // Nablus
      [31.86, 35.46, "Asia/Hebron", "palestine:31.86,35.46"], // Jericho
      [31.5, 34.47, "Asia/Gaza", "palestine:31.50,34.47"], // Gaza
      // On Israel's clock too: Jerusalem's own table near it, the phone's point beyond.
      [31.78, 35.23, "Asia/Jerusalem", "jordan:33"],
      [32.08, 34.78, "Asia/Jerusalem", "palestine:32.08,34.78"], // Tel Aviv
      [32.7, 35.3, "Asia/Jerusalem", "palestine:32.70,35.30"], // Nazareth
    ] as const) {
      const found = nearestPlaceTo(lat, lon, tz);
      expect(found.kind === "found" && found.place.id).toBe(id);
    }
  });

  it("finds nothing in the middle of the Atlantic", () => {
    expect(nearestPlaceTo(40, -40, null).kind).toBe("none");
  });

  // The Woodlands waterfront, where Johor Bahru is a little nearer than
  // Singapore's Woodlands: the phone's time zone says which country it is in.
  it.each([
    ["Asia/Singapore", "singapore:1882316"],
    ["Asia/Kuala_Lumpur", "malaysia:1732752"],
  ])(
    "at the Woodlands border, on a phone set to %s, finds %s",
    (timeZone, id) => {
      const result = nearestPlaceTo(1.45, 103.765, timeZone);
      expect(result.kind === "found" && result.place.id).toBe(id);
    }
  );

  // The middle of the King Fahd Causeway: Saudi Arabia's Al Khobar is nearer
  // than Bahrain's Hamad Town.
  it.each([
    ["Asia/Bahrain", "bahrain:290247"],
    ["Asia/Riyadh", "saudi:"],
  ])(
    "on the causeway to Bahrain, on a phone set to %s, finds %s",
    (timeZone, id) => {
      const result = nearestPlaceTo(26.18, 50.33, timeZone);
      expect(result.kind === "found" && result.place.id).toContain(id);
    }
  );

  // Bangladesh's borders: near Basirhat City (India) / Satkhira (Bangladesh)
  // and Myanmar, an Asia/Dhaka phone stays on Bangladesh's places.
  it.each([
    ["India", 22.7, 88.94, "bangladesh:1185111"],
    ["Myanmar", 20.75, 92.35, "bangladesh:1185095"],
  ])("near the %s border, finds Bangladesh", (_, latitude, longitude, id) => {
    const result = nearestPlaceTo(latitude, longitude, "Asia/Dhaka");
    expect(result.kind).toBe("found");
    expect(result.kind === "found" && result.place.id).toBe(id);
  });

  it("keeps London's timetable for a London phone, whatever its time zone", () => {
    const result = nearestPlaceTo(51.3762, -0.0982, "Asia/Singapore");
    expect(result.kind === "found" && result.place.id).toBe("london");
  });
});
