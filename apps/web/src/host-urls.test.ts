import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** KP-019: robots/sitemap must name the live qns7 host, not the stale rpq9 service. */
describe("public host URLs", () => {
  it("points robots and sitemap at kwanpass-web-stellar-qns7", () => {
    const root = resolve(process.cwd(), "public");
    const robots = readFileSync(resolve(root, "robots.txt"), "utf8");
    const sitemap = readFileSync(resolve(root, "sitemap.xml"), "utf8");
    expect(robots).toContain("https://kwanpass-web-stellar-qns7.onrender.com/sitemap.xml");
    expect(sitemap).toContain("https://kwanpass-web-stellar-qns7.onrender.com/");
    expect(robots).not.toContain("rpq9");
    expect(sitemap).not.toContain("rpq9");
  });
});
