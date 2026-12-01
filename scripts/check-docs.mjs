import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const excluded = new Set(["docs/archive", "docs/contracts", "docs/harness-log.md"]);
const stale = /services\/api|top_up\(|(?<![_A-Za-z])tap\(/;

async function scanMarkdown(relative) {
  if (excluded.has(relative)) return [];
  const absolute = path.join(root, relative);
  const entries = await readdir(absolute, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const name = `${relative}/${entry.name}`;
    if (excluded.has(name)) continue;
    if (entry.isDirectory()) {
      files.push(...(await scanMarkdown(name)));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith(".md")) files.push(name);
  }
  return files;
}

let failures = 0;
for (const file of ["README.md", "PLAN.md", ...(await scanMarkdown("docs"))]) {
  const content = await readFile(path.join(root, file), "utf8");
  for (const [index, line] of content.split(/\r?\n/).entries()) {
    if (!stale.test(line)) continue;
    console.error(`${file}:${index + 1}:${line}`);
    failures++;
  }
}

const security = await readFile(path.join(root, "docs/SECURITY.md"), "utf8");
if (!security.includes("upgrade is admin-only")) {
  console.error("docs/SECURITY.md: missing required statement: upgrade is admin-only");
  failures++;
}

if (failures) {
  console.error(`Docs check failed: ${failures} stale or missing statement(s).`);
  process.exitCode = 1;
} else {
  console.log(
    "Docs check passed: no stale service or entry-point strings; upgrade is admin-only.",
  );
}
