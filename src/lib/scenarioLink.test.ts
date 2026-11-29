import { setupFromLink } from "./scenarioLink";
import { getDefaultSettings } from "./settings";

describe("setupFromLink", () => {
  it("sets up a link's place with everything else the defaults", () => {
    expect(setupFromLink("?location=istanbul&theme=skyV2&at=2026-11-27T17:44")).toEqual({
      ...getDefaultSettings(),
      location: "istanbul",
      timeZoneNoticeSeen: true,
    });
  });

  it("leaves any other link to setup", () => {
    expect(setupFromLink("")).toBeNull();
    expect(setupFromLink("?location=paris")).toBeNull();
    expect(setupFromLink("?theme=skyV2")).toBeNull();
  });
});
