// A ZIP with stored (uncompressed) files. WAV audio barely compresses, so nothing is lost.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
function crc32(bytes) {
  let c = ~0;
  for (const b of bytes) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}
/** @param files {[path]: Uint8Array} */
export function zip(files, date = new Date()) {
  const entries = Object.entries(files).map(([path, data]) => ({ name: new TextEncoder().encode(path), data, crc: crc32(data) }));
  const directory = entries.reduce((n, e) => n + 46 + e.name.length, 0);
  const out = new Uint8Array(entries.reduce((n, e) => n + 30 + e.name.length + e.data.length, 0) + directory + 22);
  const view = new DataView(out.buffer);
  let at = 0;
  const u16 = (...values) => { for (const v of values) { view.setUint16(at, v, true); at += 2; } };
  const u32 = (...values) => { for (const v of values) { view.setUint32(at, v, true); at += 4; } };
  const put = (bytes) => { out.set(bytes, at); at += bytes.length; };
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  // Shared by both headers: version, UTF-8 names, stored, date, checksum, sizes, name length.
  const info = (e) => { u16(20, 0x800, 0, time, day); u32(e.crc, e.data.length, e.data.length); u16(e.name.length, 0); };
  for (const e of entries) {
    e.at = at;
    u32(0x04034b50); info(e); put(e.name); put(e.data);
  }
  const start = at;
  for (const e of entries) {
    u32(0x02014b50); u16(20); info(e); u16(0, 0, 0); u32(0, e.at); put(e.name);
  }
  const size = at - start;
  u32(0x06054b50); u16(0, 0, entries.length, entries.length); u32(size, start); u16(0);
  return out;
}
