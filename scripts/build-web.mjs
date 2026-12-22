import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const outputDirectory = path.join(projectRoot, "..", "www");
const sourceDirectories = ["assets", "css", "js"];
const marker = "<!-- CAPACITOR_NATIVE_BRIDGE -->";

fs.mkdirSync(outputDirectory, { recursive: true });

for (const name of sourceDirectories) {
  const source = path.join(projectRoot, "..", name);
  const destination = path.join(outputDirectory, name);
  if (!fs.existsSync(source)) {
    throw new Error(`Required web asset directory is missing: ${name}`);
  }
  fs.rmSync(destination, { recursive: true, force: true });
  fs.cpSync(source, destination, { recursive: true });
}

const sourceHtml = fs.readFileSync(path.join(projectRoot, "..", "index.html"), "utf8");
if (sourceHtml.split(marker).length !== 2) {
  throw new Error("index.html must contain exactly one native bridge marker.");
}
const bundledHtml = sourceHtml.replace(
  marker,
  '<script src="js/native-bridge.bundle.js" defer></script>'
);
fs.writeFileSync(path.join(outputDirectory, "index.html"), bundledHtml, "utf8");

await build({
  entryPoints: [path.join(projectRoot, "native-bridge.js")],
  outfile: path.join(outputDirectory, "js", "native-bridge.bundle.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  minify: true,
  legalComments: "none"
});

console.log("Prepared the offline Save365 web assets in www/.");
