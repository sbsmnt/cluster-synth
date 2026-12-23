export const rate = 48000;
export const safeName = (name, fallback = "Cluster") =>
  name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 26)
    .replace(/^-+|-+$/g, "") || fallback;

export function peak(channels) {
  let max = 0;
  for (const x of channels)
    for (let i = 0; i < x.length; i++) {
      if (!Number.isFinite(x[i])) throw Error("Invalid audio sample.");
      max = Math.max(max, Math.abs(x[i]));
    }
  return max;
}

// Little-endian integer PCM. Stereo channels share the same scale factor.
export function wav(channels, bits = 16, gain = 1) {
  const n = channels[0].length;
  if (
    ![16, 24].includes(bits) ||
    ![1, 2].includes(channels.length) ||
    !n ||
    channels.some((x) => x.length !== n)
  )
    throw Error("Invalid WAV format.");
  const width = (channels.length * bits) / 8,
    bytes = width * n;
  const out = new Uint8Array(44 + bytes + (bytes % 2)),
    v = new DataView(out.buffer);
  const tag = (i, t) => out.set(new TextEncoder().encode(t), i);
  const u16 = (i, x) => v.setUint16(i, x, true),
    u32 = (i, x) => v.setUint32(i, x, true);
  tag(0, "RIFF");
  u32(4, out.length - 8);
  tag(8, "WAVEfmt ");
  u32(16, 16);
  u16(20, 1);
  u16(22, channels.length);
  u32(24, rate);
  u32(28, rate * width);
  u16(32, width);
  u16(34, bits);
  tag(36, "data");
  u32(40, bytes);
  const scale = 2 ** (bits - 1);
  let pos = 44;
  for (let i = 0; i < n; i++)
    for (let ch = 0; ch < channels.length; ch++) {
      const x = Math.max(
        -scale,
        Math.min(scale - 1, Math.round(channels[ch][i] * gain * scale)),
      );
      out[pos++] = x;
      out[pos++] = x >> 8;
      if (bits === 24) out[pos++] = x >> 16;
    }
  return out;
}
