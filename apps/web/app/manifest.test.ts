import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("web app manifest", () => {
  it("names FamilySocial and uses standalone display", () => {
    const data = manifest();
    expect(data.name).toBe("FamilySocial");
    expect(data.short_name).toBe("FamilySocial");
    expect(data.display).toBe("standalone");
    expect(data.theme_color).toBe("#9B4D9B");
    expect(data.icons?.map((icon) => icon.src)).toEqual([
      "/icon-192.png",
      "/icon-512.png",
      "/icon-512-maskable.png",
    ]);
    expect(data.start_url).toBe("/");
    expect(data.icons?.some((icon) => icon.purpose === "maskable")).toBe(true);
  });
});
