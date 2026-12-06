// brand/backlot-icon.svg -> assets/icon.png (1024), assets/icon.ico (16..256, PNG gömülü), src/assets/logo.png (256).
//   node scripts/make-icons.mjs
import { Resvg } from "@resvg/resvg-js";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const svg = fs.readFileSync(path.join(root, "brand", "backlot-icon.svg"), "utf8");
const png = (size) => new Resvg(svg, { fitTo: { mode: "width", value: size } }).render().asPng();

fs.writeFileSync(path.join(root, "assets", "icon.png"), png(1024));
fs.writeFileSync(path.join(root, "src", "assets", "logo.png"), png(256));

// ICO: başlık (6) + her boyut için dizin girdisi (16) + PNG verileri
const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = sizes.map(png);
const header = Buffer.alloc(6);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = 6 + 16 * sizes.length;
const entries = sizes.map((size, i) => {
	const e = Buffer.alloc(16);
	e[0] = size === 256 ? 0 : size;
	e[1] = size === 256 ? 0 : size;
	e.writeUInt16LE(1, 4);
	e.writeUInt16LE(32, 6);
	e.writeUInt32LE(images[i].length, 8);
	e.writeUInt32LE(offset, 12);
	offset += images[i].length;
	return e;
});
fs.writeFileSync(path.join(root, "assets", "icon.ico"), Buffer.concat([header, ...entries, ...images]));
console.log("icon.png, icon.ico (" + sizes.join(", ") + "), src/assets/logo.png yazıldı");
