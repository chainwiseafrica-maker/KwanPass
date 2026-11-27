import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("installable shell", () => {
  it("ships a standalone manifest with icons", () => {
    const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8")) as {
      display: string;
      start_url: string;
      icons: { src: string; purpose?: string; sizes?: string }[];
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.start_url).toBe("./");
    expect(manifest.icons.map((icon) => icon.src)).toEqual(
      expect.arrayContaining(["icon.svg", "icon-192.png", "icon-512.png", "icon-maskable.png", "apple-touch-icon.png"]),
    );
    expect(manifest.icons.some((icon) => icon.purpose === "maskable" && icon.src.endsWith(".png"))).toBe(true);
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512", "180x180"]),
    );
  });

  it("sets a viewport that respects the safe area", () => {
    const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
    expect(html).toContain("viewport-fit=cover");
    expect(html).toContain('rel="manifest"');
  });

  it("lets this site use the camera and location", () => {
    const yaml = readFileSync(new URL("../../../render.yaml", import.meta.url), "utf8");
    expect(yaml).toContain("camera=(self)");
    expect(yaml).toContain("geolocation=(self)");
    expect(yaml).not.toContain("camera=()");
  });
});
