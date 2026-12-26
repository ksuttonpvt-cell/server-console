// Artwork for the page, read from the game files on this PC: the logos and item/block textures
// inside each mod in the server's mods folder, and vanilla textures from the Minecraft game the
// player has installed (CurseForge or the normal launcher). Nothing is copied anywhere else:
// the pictures are only shown on this console's own page.
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), zlib = require('zlib');

// ---------------------------------------------------------------- reading zip / jar files
// Returns { names: Map(name -> entry), read(name) -> Buffer|null }. Reads only the parts it needs.
function openZip(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size, tail = Math.min(size, 65557), buf = Buffer.alloc(tail);
    fs.readSync(fd, buf, 0, tail, size - tail);
    let eocd = -1; for (let i = tail - 22; i >= 0; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('not a zip file');
    let count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
    if (cdOff === 0xffffffff || count === 0xffff) {      // zip64: find the zip64 end record
      const loc = eocd - 20; if (loc >= 0 && buf.readUInt32LE(loc) === 0x07064b50) {
        const z64 = Number(buf.readBigUInt64LE(loc + 8)), b64 = Buffer.alloc(56); fs.readSync(fd, b64, 0, 56, z64);
        count = Number(b64.readBigUInt64LE(32)); cdSize = Number(b64.readBigUInt64LE(40)); cdOff = Number(b64.readBigUInt64LE(48));
      }
    }
    if (cdSize > 64 * 1024 * 1024) throw new Error('zip directory too big');
    const cd = Buffer.alloc(cdSize); fs.readSync(fd, cd, 0, cdSize, cdOff);
    const names = new Map(); let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const method = cd.readUInt16LE(p + 10), comp = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nlen = cd.readUInt16LE(p + 28), xlen = cd.readUInt16LE(p + 30), clen = cd.readUInt16LE(p + 32), off = cd.readUInt32LE(p + 42);
      const name = cd.toString('utf8', p + 46, p + 46 + nlen);
      names.set(name, { method, comp, usize, off }); p += 46 + nlen + xlen + clen;
    }
    return { file, names };
  } finally { fs.closeSync(fd); }
}
function readEntry(zip, name, max = 4 * 1024 * 1024) {
  const e = zip.names.get(name); if (!e || e.usize > max || e.comp > max) return null;
  const fd = fs.openSync(zip.file, 'r');
  try {
    const h = Buffer.alloc(30); fs.readSync(fd, h, 0, 30, e.off); if (h.readUInt32LE(0) !== 0x04034b50) return null;
    const start = e.off + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), data = Buffer.alloc(e.comp); fs.readSync(fd, data, 0, e.comp, start);
    if (e.method === 0) return data;
    if (e.method === 8) return zlib.inflateRawSync(data, { maxOutputLength: max });
    return null;
  } catch { return null; } finally { fs.closeSync(fd); }
}
const isPng = b => b && b.length > 24 && b.readUInt32BE(0) === 0x89504e47;
const pngSize = b => [b.readUInt32BE(16), b.readUInt32BE(20)];

// ---------------------------------------------------------------- mods
// From neoforge.mods.toml / mods.toml (or fabric.mod.json): id, name, version, logo file.
function modInfo(zip) {
  for (const f of ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml']) {
    const b = readEntry(zip, f, 512 * 1024); if (!b) continue;
    const t = b.toString('utf8'), first = t.split(/\[\[mods\]\]/)[1] || '';
    // value in "double" or 'single' quotes (an apostrophe inside double quotes is fine: "Farmer's Delight")
    const get = (src, k) => { const m = new RegExp(`^\\s*${k}\\s*=\\s*(?:"((?:[^"\\\\\\n]|\\\\.)*)"|'([^'\\n]*)')`, 'm').exec(src); return m ? (m[1] ?? m[2]).replace(/\\(["\\])/g, '$1') : null; };
    return { id: get(first, 'modId'), name: get(first, 'displayName'), version: get(first, 'version'), logo: get(first, 'logoFile') || get(t, 'logoFile'), authors: get(first, 'authors') };
  }
  const fj = readEntry(zip, 'fabric.mod.json', 512 * 1024);
  if (fj) { try { const j = JSON.parse(fj.toString('utf8')); return { id: j.id, name: j.name, version: j.version, logo: typeof j.icon === 'string' ? j.icon : null }; } catch {} }
  return null;
}
// Builds (and caches) what's inside each mod: its logo and a few item and block pictures.
function scanMods(modsDir, cacheFile) {
  let cache = {}; try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
  const out = [], next = {};
  let files = []; try { files = fs.readdirSync(modsDir).filter(f => /\.jar$/i.test(f)); } catch { return out; }
  for (const f of files) {
    const full = path.join(modsDir, f); let st; try { st = fs.statSync(full); } catch { continue; }
    const key = `v2|${f}|${st.size}|${Math.floor(st.mtimeMs)}`;   // v2: bump when what is read from mods changes
    let m = cache[key];
    if (!m) {
      try {
        const zip = openZip(full), info = modInfo(zip) || {};
        if (!info.version || /\$\{/.test(info.version)) {       // "${file.jarVersion}": the real one is in the manifest or the file name
          const mf = readEntry(zip, 'META-INF/MANIFEST.MF', 256 * 1024), mv = mf && /^Implementation-Version:\s*(\S+)/m.exec(mf.toString('utf8'));
          const fv = /[-_](\d+(?:\.\d+)+[\w.+-]*)\.jar$/i.exec(f);
          info.version = mv ? mv[1] : fv ? fv[1] : null;
        }
        let logo = info.logo ? (zip.names.has(info.logo) ? info.logo : [...zip.names.keys()].find(n => n.endsWith('/' + info.logo) || n === info.logo.replace(/^\//, ''))) : null;
        if (logo) { const b = readEntry(zip, logo, 2 * 1024 * 1024); if (!isPng(b)) logo = null; }
        const items = [], blocks = [];
        for (const n of zip.names.keys()) {
          const mm = /^assets\/([^/]+)\/textures\/(item|block)\/([^/]+)\.png$/.exec(n); if (!mm) continue;
          (mm[2] === 'item' ? items : blocks).push(n);
        }
        // prefer plain names (no _top, _side, _on...) and skip animation strips later
        const pick = (list, k) => list.filter(n => !/_(top|bottom|side|front|back|on|off|overlay|inner|outer|\d+)\.png$/.test(n)).sort().slice(0, k);
        m = { file: f, id: info.id || f.replace(/[-_.]?\d.*$/, '').toLowerCase(), name: info.name || f.replace(/\.jar$/i, ''), version: info.version, authors: info.authors, logo, items: pick(items, 24), blocks: pick(blocks, 12), counts: { items: items.length, blocks: blocks.length } };
      } catch (e) { m = { file: f, id: f, name: f.replace(/\.jar$/i, ''), error: e.message, items: [], blocks: [], counts: { items: 0, blocks: 0 } }; }
    }
    next[key] = m; out.push(m);
  }
  try { fs.mkdirSync(path.dirname(cacheFile), { recursive: true }); fs.writeFileSync(cacheFile, JSON.stringify(next)); } catch {}
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name)));
}

// ---------------------------------------------------------------- vanilla Minecraft
// Where the game the player plays with is usually installed
function findClientJar(mcVersion, extra = []) {
  const v = mcVersion || '1.21.1', home = os.homedir(), appdata = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const tries = [...extra,
    path.join(appdata, '.minecraft', 'versions', v, `${v}.jar`),
    path.join(home, 'curseforge', 'minecraft', 'Install', 'versions', v, `${v}.jar`),
    path.join(home, 'Documents', 'Curse', 'Minecraft', 'Install', 'versions', v, `${v}.jar`),
    path.join(home, '.minecraft', 'versions', v, `${v}.jar`),
    path.join(home, 'Library', 'Application Support', 'minecraft', 'versions', v, `${v}.jar`)];
  return tries.find(f => { try { return f && fs.statSync(f).isFile(); } catch { return false; } }) || null;
}
// The vanilla pictures the page uses, by name. Each is a list of places to look (newest first).
const VANILLA = {
  grass_side: ['block/grass_block_side'], grass_top: ['block/grass_block_top'], dirt: ['block/dirt'], stone: ['block/stone'], cobble: ['block/cobblestone'],
  planks: ['block/oak_planks'], log: ['block/oak_log'], bricks: ['block/stone_bricks'], deepslate: ['block/deepslate'], obsidian: ['block/obsidian'],
  bookshelf: ['block/bookshelf'], crafting: ['block/crafting_table_front'], furnace: ['block/furnace_front'], torch: ['block/torch'], lantern: ['item/lantern', 'block/lantern'],
  diamond: ['item/diamond'], emerald: ['item/emerald'], iron: ['item/iron_ingot'], gold: ['item/gold_ingot'], redstone: ['item/redstone'],
  pickaxe: ['item/diamond_pickaxe'], sword: ['item/diamond_sword'], axe: ['item/iron_axe'], shovel: ['item/iron_shovel'], bow: ['item/bow'],
  clock: ['item/clock_00'], compass: ['item/compass_16', 'item/compass_00'], map: ['item/filled_map', 'item/map'], book: ['item/writable_book'], written: ['item/written_book'],
  name_tag: ['item/name_tag'], bucket: ['item/bucket'], water: ['item/water_bucket'], lava: ['item/lava_bucket'], bread: ['item/bread'], apple: ['item/golden_apple'],
  totem: ['item/totem_of_undying'], pearl: ['item/ender_pearl'], eye: ['item/ender_eye'], star: ['item/nether_star'], bell: ['item/bell'], tnt: ['block/tnt_side'],
  feather: ['item/feather'], paper: ['item/paper'], chest_minecart: ['item/chest_minecart'], hopper: ['item/hopper'], repeater: ['item/repeater'],
  barrier: ['item/barrier'], spyglass: ['item/spyglass'], recovery: ['item/recovery_compass_16', 'item/recovery_compass_00'], experience: ['item/experience_bottle'],
  heart: ['gui/sprites/hud/heart/full'], hunger: ['gui/sprites/hud/food_full'],
};
function vanillaIndex(jarFile) {
  const zip = openZip(jarFile), have = {};
  for (const [k, list] of Object.entries(VANILLA)) for (const n of list) { const e = `assets/minecraft/textures/${n}.png`; if (zip.names.has(e)) { have[k] = e; break; } }
  return { jar: jarFile, have, zip };
}

module.exports = { openZip, readEntry, isPng, pngSize, modInfo, scanMods, findClientJar, vanillaIndex, VANILLA };
