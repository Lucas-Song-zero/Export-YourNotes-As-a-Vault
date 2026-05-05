import { zipSync } from "fflate";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pluginRoot = path.join(__dirname, "..");
const repoRoot = path.join(pluginRoot, "..");
const releaseDir = path.join(repoRoot, "release");

const files = ["main.js", "manifest.json", "styles.css"];
const entries = {};
for (const name of files) {
	const p = path.join(pluginRoot, name);
	if (!fs.existsSync(p)) {
		console.error(`Missing required file: ${p}`);
		process.exit(1);
	}
	const buf = fs.readFileSync(p);
	entries[name] = new Uint8Array(buf);
}

const zipped = zipSync(entries, { level: 6 });
fs.mkdirSync(releaseDir, { recursive: true });
const version = JSON.parse(
	fs.readFileSync(path.join(pluginRoot, "manifest.json"), "utf8"),
).version;
const outName = `export-notes-with-attachments-${version}.zip`;
const outPath = path.join(releaseDir, outName);
fs.writeFileSync(outPath, zipped);
console.log("Release zip:", outPath);
