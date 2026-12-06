// Roblox ikili place dosyasını (.rbxl) Lune / rbx-dom'dan BAĞIMSIZ okur ve iki dosyayı öğe öğe karşılaştırır.
// Birleştirme motorunun (merge.luau) haritaya dokunmadığını ikinci bir yoldan kanıtlamak için: her öğenin her özelliği
// (yol + değer) iki dosyada da aynı olmalı. Sıra, referans numarası ve kodlama biçimi (ör. Tags: SharedString -> String,
// CFrame: dönüş kimliği -> matris) farkları yok sayılır; değer farkı sayılmaz.
//   node rbxl-inspect.mjs <dosya.rbxl>
//   node rbxl-inspect.mjs --compare <önce.rbxl> <sonra.rbxl> [--skip yol,yol] (yol: "ServerScriptService/Server")
import fs from "node:fs";
import { t } from "../core/i18n.mjs";
import zlib from "node:zlib";
import crypto from "node:crypto";

function lz4(src, outLen) {
	const out = Buffer.allocUnsafe(outLen);
	let i = 0, o = 0;
	while (i < src.length) {
		const token = src[i++];
		let lit = token >> 4;
		if (lit === 15) { let b; do { b = src[i++]; lit += b; } while (b === 255); }
		src.copy(out, o, i, i + lit); i += lit; o += lit;
		if (i >= src.length) break;
		const offset = src[i] | (src[i + 1] << 8); i += 2;
		let len = token & 15;
		if (len === 15) { let b; do { b = src[i++]; len += b; } while (b === 255); }
		len += 4;
		let from = o - offset;
		for (let n = 0; n < len; n++) out[o++] = out[from++];
	}
	return out;
}

function interleavedI32(buf, pos, count) {
	const values = new Array(count);
	for (let n = 0; n < count; n++) {
		const v = ((buf[pos + n] << 24) | (buf[pos + count + n] << 16) | (buf[pos + 2 * count + n] << 8) | buf[pos + 3 * count + n]) >>> 0;
		values[n] = (v >>> 1) ^ -(v & 1);
	}
	return values;
}
function interleavedU32(buf, pos, count) {
	const values = new Array(count);
	for (let n = 0; n < count; n++) values[n] = ((buf[pos + n] << 24) | (buf[pos + count + n] << 16) | (buf[pos + 2 * count + n] << 8) | buf[pos + 3 * count + n]) >>> 0;
	return values;
}

// Sabit genişlikli türler: art arda gelen "bayt düzlemli" dizilerin genişlikleri
const PLANES = {
	0x03: [4], 0x04: [4], 0x06: [4, 4], 0x07: [4, 4, 4, 4], 0x0b: [4], 0x0c: [4, 4, 4], 0x0d: [4, 4], 0x0e: [4, 4, 4],
	0x12: [4], 0x18: [4, 4, 4, 4], 0x1a: [1, 1, 1], 0x1b: [8], 0x21: [8],
};
const SEQUENTIAL = { 0x02: 1, 0x05: 8, 0x08: 24, 0x09: 1, 0x0a: 1, 0x14: 6, 0x17: 8 };
const SKIP_TYPES = new Set([0x1f]); // UniqueId: yeniden üretilir (Ref'ler hedefin yoluna çevrilip karşılaştırılır)
const SKIP_PROPS = new Set(["UniqueId", "HistoryId", "ScriptGuid"]);

const NORMALS = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
function rotationFromId(id) {
	const x = NORMALS[Math.floor((id - 1) / 6)], y = NORMALS[(id - 1) % 6];
	if (!x || !y) return null;
	const z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
	const b = Buffer.alloc(36);
	const m = [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
	m.forEach((v, i) => b.writeFloatLE(v + 0, i * 4)); // + 0: -0 -> 0
	return b;
}
// rbx-dom eksene hizalı sayılacak kadar yakın matrisi (hata ~1e-7, pi'nin float yuvarlaması) dönüş kimliğine çevirir;
// aynı değer sayılır: bütün girdiler -1 / 0 / 1'e 1e-5'ten yakınsa yuvarlanır.
// LOOSE: rbx-dom'un kuralı (ölçüldü): bir eksen vektörünün iki bileşeni ~0 ise üçüncüsünün büyüklüğüne bakmadan
// eksene yuvarlar (ör. ModelMeshCFrame'de 0.99986 -> 1). Önce sıkı kuralla karşılaştırılır; yalnız gevşek kuralla
// eşleşen özellikler raporda "relaxed" olarak ayrıca listelenir.
let LOOSE = false;
function canonMatrix(buf) {
	const b = Buffer.from(buf);
	const v = [];
	for (let i = 0; i < 9; i++) v.push(b.readFloatLE(i * 4));
	let snap = v.every((x) => Math.abs(x - Math.round(x)) < 1e-5 && Math.abs(Math.round(x)) <= 1);
	let target = v.map((x) => Math.round(x));
	if (!snap && LOOSE) {
		target = v.map(() => 0);
		snap = true;
		for (let c = 0; c < 3 && snap; c++) {
			const col = [v[c], v[3 + c], v[6 + c]];
			const big = col.map((x, i) => [Math.abs(x), i]).sort((p, q) => q[0] - p[0])[0][1];
			if (col.some((x, i) => i !== big && Math.abs(x) > 1e-5) || Math.abs(col[big]) < 0.9) snap = false;
			else target[big * 3 + c] = Math.sign(col[big]);
		}
	}
	for (let i = 0; i < 9; i++) b.writeFloatLE(snap ? target[i] + 0 : v[i] + 0, i * 4);
	return b;
}

// AttributesSerialize: öznitelikler ada göre sıralanır, CFrame dönüşü kurala bağlanır (rbx-dom sırayı ve kodlamayı değiştirir)
function canonAttributes(blob) {
	try {
		if (blob.length < 4) return blob;
		const count = blob.readUInt32LE(0);
		let p = 4;
		const str = () => { const l = blob.readUInt32LE(p); p += 4 + l; return blob.subarray(p - l, p); };
		const entries = [];
		for (let n = 0; n < count; n++) {
			const key = str().toString("utf8");
			const type = blob[p++];
			const start = p;
			let value = null;
			if (type === 0x02) str();
			else if (type === 0x03) p += 1;
			else if (type === 0x05) p += 4;
			else if (type === 0x06) p += 8;
			else if (type === 0x09) p += 8;
			else if (type === 0x0a) p += 16;
			else if (type === 0x0e) p += 4;
			else if (type === 0x0f) p += 12;
			else if (type === 0x10) p += 8;
			else if (type === 0x11) p += 12;
			else if (type === 0x14) {
				const pos = blob.subarray(p, p + 12); p += 12;
				const id = blob[p++];
				let rot;
				if (id === 0) { rot = canonMatrix(blob.subarray(p, p + 36)); p += 36; } else rot = rotationFromId(id);
				if (!rot) return blob;
				value = Buffer.concat([pos, rot]);
			}
			else if (type === 0x15) { str(); p += 4; }
			else if (type === 0x17) { const k = blob.readUInt32LE(p); p += 4 + k * 12; }
			else if (type === 0x19) { const k = blob.readUInt32LE(p); p += 4 + k * 20; }
			else if (type === 0x1b) p += 8;
			else if (type === 0x1c) p += 16;
			else if (type === 0x21) { p += 3; str(); str(); }
			else return blob;
			if (p > blob.length) return blob;
			entries.push([key, Buffer.concat([Buffer.from([type]), value ?? blob.subarray(start, p)])]);
		}
		if (p !== blob.length) return blob;
		entries.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
		return Buffer.concat(entries.flatMap(([k, v]) => [Buffer.from(k + "\0"), v, Buffer.from([0xff])]));
	} catch {
		return blob;
	}
}

function gatherPlanes(body, pos, count, widths) {
	const total = widths.reduce((a, b) => a + b, 0);
	const out = Array.from({ length: count }, () => Buffer.allocUnsafe(total));
	let base = pos, off = 0;
	for (const w of widths) {
		for (let j = 0; j < w; j++) for (let n = 0; n < count; n++) out[n][off + j] = body[base + j * count + n];
		base += w * count; off += w;
	}
	return { values: out, end: base };
}
function readCFrames(body, pos, count) {
	const rots = [];
	for (let n = 0; n < count; n++) {
		const id = body[pos++];
		if (id === 0) { rots.push(canonMatrix(body.subarray(pos, pos + 36))); pos += 36; }
		else { const r = rotationFromId(id); if (!r) return null; rots.push(r); }
	}
	const p = gatherPlanes(body, pos, count, [4, 4, 4]);
	return { values: rots.map((r, n) => Buffer.concat([r, p.values[n]])), end: p.end };
}

// Bir PROP gövdesini öğe başına değere böler; çözülemeyen tür için null (yalnız bütün olarak karşılaştırılır)
function splitValues(type, body, count, sstr, pathOf) {
	if (type === 0x13) {
		// Ref: referans numaraları (delta kodlu) dosyadan dosyaya değişir; değer = gösterilen öğenin yolu
		if (!pathOf) return null;
		let acc = 0;
		return interleavedI32(body, 0, count).map((d) => { acc += d; return Buffer.from(acc < 0 ? "\0null" : "\0ref:" + (pathOf(acc) ?? "?")); });
	}
	if (PLANES[type]) return gatherPlanes(body, 0, count, PLANES[type]).values;
	if (SEQUENTIAL[type]) { const w = SEQUENTIAL[type]; return Array.from({ length: count }, (_, n) => body.subarray(n * w, n * w + w)); }
	if (type === 0x01 || type === 0x1d) {
		const out = []; let p = 0;
		for (let n = 0; n < count; n++) { const l = body.readUInt32LE(p); out.push(body.subarray(p + 4, p + 4 + l)); p += 4 + l; }
		return out;
	}
	if (type === 0x1c) return interleavedU32(body, 0, count).map((i) => sstr[i] ?? Buffer.from("?" + i));
	if (type === 0x22) {
		// Content: kaynak türleri (0 yok, 1 adres, 2 nesne) + adres listesi + nesne referansları. Değer = adres metni
		// (eski biçimdeki MeshId / TextureID / Image dizgileriyle aynı kurala gelir).
		const kinds = interleavedI32(body, 0, count); // zigzag: 0 yok, 1 adres, 2 nesne
		if (kinds.some((k) => k < 0 || k > 2)) return null;
		let p = 4 * count;
		const uriCount = body.readUInt32LE(p); p += 4;
		const uris = [];
		for (let n = 0; n < uriCount; n++) { const l = body.readUInt32LE(p); uris.push(body.subarray(p + 4, p + 4 + l)); p += 4 + l; }
		let u = 0;
		const out = kinds.map((k) => (k === 1 ? uris[u++] : k === 2 ? Buffer.from("\0object") : Buffer.alloc(0)));
		return u === uriCount ? out : null;
	}
	if (type === 0x10) return readCFrames(body, 0, count)?.values ?? null;
	if (type === 0x1e) {
		if (body[0] !== 0x10) return null;
		const c = readCFrames(body, 1, count);
		if (!c || body[c.end] !== 0x02) return null;
		return c.values.map((v, n) => (body[c.end + 1 + n] ? v : Buffer.from("none")));
	}
	if (type === 0x19) {
		const out = []; let p = 0;
		for (let n = 0; n < count; n++) {
			const flag = body[p];
			// bit0: özel fizik var (5 float); bit1: yeni biçim işareti (özel fizik varsa +1 float). Özel fizik yoksa
			// 0 ile 2 aynı anlamdadır (rbx-dom 0 yazar).
			const len = (flag & 1) === 0 ? 1 : flag === 1 ? 21 : flag === 3 ? 25 : -1;
			if (len < 0 || flag > 3) return null;
			out.push((flag & 1) === 0 ? Buffer.from([0]) : body.subarray(p + 1, p + len)); p += len;
		}
		return out;
	}
	if (type === 0x15 || type === 0x16) {
		const w = type === 0x15 ? 12 : 20; const out = []; let p = 0;
		for (let n = 0; n < count; n++) { const k = body.readUInt32LE(p); out.push(body.subarray(p, p + 4 + k * w)); p += 4 + k * w; }
		return out;
	}
	if (type === 0x20) {
		const out = []; let p = 0;
		for (let n = 0; n < count; n++) {
			const s = p; let l = body.readUInt32LE(p); p += 4 + l + 3; l = body.readUInt32LE(p); p += 4 + l;
			out.push(body.subarray(s, p));
		}
		return out;
	}
	return null;
}

export function inspect(file) {
	const buf = fs.readFileSync(file);
	if (buf.subarray(0, 8).toString("latin1") !== "<roblox!") throw new Error(t("Not a binary .rbxl file: {file}", { file }));
	const numClasses = buf.readInt32LE(16), numInstances = buf.readInt32LE(20);
	let pos = 32;
	const classes = new Map(); // classId -> { name, refs, props: Map(prop -> { type, body }) }
	const parents = new Map();
	const sstr = [];
	while (pos < buf.length) {
		const name = buf.subarray(pos, pos + 4).toString("latin1").replace(/\0/g, "");
		const cLen = buf.readUInt32LE(pos + 4), uLen = buf.readUInt32LE(pos + 8);
		pos += 16;
		let data;
		if (cLen === 0) { data = buf.subarray(pos, pos + uLen); pos += uLen; }
		else {
			const raw = buf.subarray(pos, pos + cLen); pos += cLen;
			data = raw.readUInt32LE(0) === 0xfd2fb528 ? zlib.zstdDecompressSync(raw) : lz4(raw, uLen);
		}
		if (name === "SSTR") {
			const count = data.readUInt32LE(4); let p = 8;
			for (let n = 0; n < count; n++) { p += 16; const l = data.readUInt32LE(p); sstr.push(data.subarray(p + 4, p + 4 + l)); p += 4 + l; }
		} else if (name === "INST") {
			const id = data.readUInt32LE(0), nl = data.readUInt32LE(4);
			const cname = data.subarray(8, 8 + nl).toString("utf8");
			let p = 8 + nl + 1;
			const count = data.readUInt32LE(p); p += 4;
			let acc = 0;
			const refs = interleavedI32(data, p, count).map((d) => (acc += d));
			classes.set(id, { name: cname, refs, props: new Map() });
		} else if (name === "PROP") {
			const id = data.readUInt32LE(0), nl = data.readUInt32LE(4);
			const pname = data.subarray(8, 8 + nl).toString("utf8");
			classes.get(id).props.set(pname, { type: data[8 + nl], body: data.subarray(8 + nl + 1) });
		} else if (name === "PRNT") {
			const count = data.readUInt32LE(1);
			const kids = interleavedI32(data, 5, count), pars = interleavedI32(data, 5 + 4 * count, count);
			let a = 0, b = 0;
			for (let n = 0; n < count; n++) { a += kids[n]; b += pars[n]; parents.set(a, b); }
		} else if (name === "END") break;
	}
	// Yollar
	const nameOf = new Map();
	for (const cls of classes.values()) {
		const np = cls.props.get("Name");
		const names = np ? splitValues(np.type, np.body, cls.refs.length, sstr) : null;
		cls.refs.forEach((r, n) => nameOf.set(r, names ? names[n].toString("utf8") : cls.name));
	}
	const pathCache = new Map();
	const pathOf = (r) => {
		if (!nameOf.has(r)) return undefined;
		let p = pathCache.get(r);
		if (p === undefined) {
			const parent = parents.get(r);
			p = parent === undefined || parent < 0 ? nameOf.get(r) : pathOf(parent) + "/" + nameOf.get(r);
			pathCache.set(r, p);
		}
		return p;
	};
	return { file, size: buf.length, numClasses, numInstances, classes, sstr, pathOf };
}

const sha = (...parts) => { const h = crypto.createHash("sha1"); for (const p of parts) h.update(p); return h.digest("base64").slice(0, 20); };

// skip: yönetilen (kodu değişen) düğümlerin yolları; onların içindeki öğeler karşılaştırılmaz
export function compare(a, b, skip = []) {
	const skipped = (p) => skip.some((s) => p === s || p.startsWith(s + "/"));
	const index = (x) => {
		const out = new Map(); // class -> { paths: [], keep: [], props }
		for (const cls of x.classes.values()) {
			const paths = cls.refs.map((r) => x.pathOf(r));
			const keep = paths.map((p) => !skipped(p));
			if (keep.some(Boolean)) out.set(cls.name, { cls, paths, keep, sstr: x.sstr, pathOf: x.pathOf });
		}
		return out;
	};
	const A = index(a), B = index(b);
	const res = { instances: 0, classes: 0, properties: 0, values: 0, opaque: [], differences: [], lostProps: [], newProps: [], relaxed: [], migrated: [], refs: 0 };
	const values = (p, entry, prop) => {
		const v = splitValues(p.type, p.body, entry.cls.refs.length, entry.sstr, entry.pathOf);
		return v && prop === "AttributesSerialize" ? v.map(canonAttributes) : v;
	};
	const bag = (entry, values) => {
		const m = new Map();
		entry.paths.forEach((p, n) => {
			if (!entry.keep[n]) return;
			const k = sha(p, "\0", values ? values[n] : "");
			m.set(k, (m.get(k) || 0) + 1);
			if (!m.has("#" + k)) m.set("#" + k, p);
		});
		return m;
	};
	const diffBags = (x, y) => {
		let onlyA = 0, onlyB = 0; const samples = [];
		for (const [k, n] of x) { if (k[0] === "#") continue; const d = n - (y.get(k) || 0); if (d > 0) { onlyA += d; if (samples.length < 3) samples.push(x.get("#" + k)); } }
		for (const [k, n] of y) { if (k[0] === "#") continue; const d = n - (x.get(k) || 0); if (d > 0) { onlyB += d; if (samples.length < 3) samples.push(y.get("#" + k)); } }
		return { onlyA, onlyB, samples };
	};
	for (const name of new Set([...A.keys(), ...B.keys()])) {
		const ea = A.get(name), eb = B.get(name);
		const empty = { paths: [], keep: [], cls: { props: new Map(), refs: [] } };
		const d = diffBags(bag(ea || empty), bag(eb || empty));
		res.classes++;
		res.instances += (ea || empty).keep.filter(Boolean).length;
		if (d.onlyA || d.onlyB) { res.differences.push({ class: name, kind: "instance", removed: d.onlyA, added: d.onlyB, samples: d.samples }); continue; }
		for (const prop of new Set([...ea.cls.props.keys(), ...eb.cls.props.keys()])) {
			if (prop === "Name" || SKIP_PROPS.has(prop)) continue;
			const pa = ea.cls.props.get(prop), pb = eb.cls.props.get(prop);
			if (!pa || !pb) {
				const present = pa || pb, entry = pa ? ea : eb;
				(pa ? res.lostProps : res.newProps).push({ class: name, prop, type: present.type, bytes: present.body.length, instances: entry.keep.filter(Boolean).length, hex: present.body.subarray(0, 24).toString("hex"), _p: present, _e: entry });
				continue;
			}
			if (SKIP_TYPES.has(pa.type) && SKIP_TYPES.has(pb.type)) continue;
			if (pa.type === 0x13) res.refs += ea.keep.filter(Boolean).length;
			res.properties++;
			let va = values(pa, ea, prop), vb = values(pb, eb, prop);
			if (!va || !vb) {
				// Öğe başına bölünemeyen tür: yönetilen öğe yoksa ve bütün gövde aynıysa geçer
				const same = pa.type === pb.type && pa.body.equals(pb.body);
				res.opaque.push({ class: name, prop, type: pa.type, same });
				if (!same) res.differences.push({ class: name, prop, kind: "opaque", type: pa.type, before: pa.body.length, after: pb.body.length });
				continue;
			}
			let dv = diffBags(bag(ea, va), bag(eb, vb));
			res.values += ea.keep.filter(Boolean).length;
			if (dv.onlyA || dv.onlyB) {
				// İkinci geçiş: rbx-dom'un gevşek eksen yuvarlaması
				LOOSE = true;
				const loose = diffBags(bag(ea, values(pa, ea, prop)), bag(eb, values(pb, eb, prop)));
				LOOSE = false;
				if (!loose.onlyA && !loose.onlyB) res.relaxed.push({ class: name, prop, count: Math.max(dv.onlyA, dv.onlyB), samples: dv.samples });
				else res.differences.push({ class: name, prop, kind: "value", type: pa.type, changed: Math.max(dv.onlyA, dv.onlyB), samples: dv.samples });
			}
		}
	}
	// Taşınan özellik: eski dizgi (MeshId, TextureID, Image...) yeni Content özelliğine aynı değerlerle geçtiyse kayıp değildir
	for (const lost of [...res.lostProps]) {
		const lv = splitValues(lost._p.type, lost._p.body, lost._e.cls.refs.length, lost._e.sstr);
		if (!lv) continue;
		const match = res.newProps.find((n) => {
			if (n.class !== lost.class) return false;
			const nv = splitValues(n._p.type, n._p.body, n._e.cls.refs.length, n._e.sstr);
			if (!nv) return false;
			const d = diffBags(bag(lost._e, lv), bag(n._e, nv));
			return !d.onlyA && !d.onlyB;
		});
		if (match) {
			res.migrated.push({ class: lost.class, from: lost.prop, to: match.prop, instances: lost.instances });
			res.values += lost.instances;
			res.lostProps.splice(res.lostProps.indexOf(lost), 1);
			res.newProps.splice(res.newProps.indexOf(match), 1);
		}
	}
	for (const x of [...res.lostProps, ...res.newProps]) { delete x._p; delete x._e; }
	return res;
}

export function summary(x) {
	const rows = [...x.classes.values()].map((c) => [c.name, c.refs.length]).sort((p, q) => q[1] - p[1]);
	return { size: x.size, instances: x.numInstances, classes: x.numClasses, top: Object.fromEntries(rows.slice(0, 12)) };
}

const self = import.meta.url.split("/").pop();
if (process.argv[1] && process.argv[1].replace(/\\/g, "/").split("/").pop() === self) {
	const args = process.argv.slice(2);
	if (args[0] === "--compare") {
		const s = args.indexOf("--skip");
		console.log(JSON.stringify(compare(inspect(args[1]), inspect(args[2]), s > 0 ? args[s + 1].split(",") : []), null, 1));
	} else {
		console.log(JSON.stringify(summary(inspect(args[0])), null, 1));
	}
}
