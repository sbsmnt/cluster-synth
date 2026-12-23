// Combine invented syllables, short technical fragments and take numbers.
const onsets = "v k dr sk th r tr l n br q m s p gl kr f z cl".split(" ");
const vowels = "a e i o u ae ei ia au oe y".split(" ");
const links = "l r n t ss m v d x c".split(" ");
const ends = "ek um is en ix ar on et a ul ir yn os ia".split(" ");
const tags = "rms clk seq sub fm nil wrp mod aux phs rez idx dly vrt".split(
  " ",
);
const textures =
  "felt glass chalk wire silk resin salt frost tin dusk silt wax".split(" ");
const forms =
  "fold seam drift cell trace bend mesh hinge fault arc splice phase".split(
    " ",
  );

export function projectTitle(exclude = [], random = Math.random) {
  const recent = new Set(exclude.map((x) => x.trim().toLowerCase()));
  const pick = (a) => a[Math.floor(random() * a.length)];
  const stem = () => pick(onsets) + pick(vowels) + pick(links);
  const word = () => stem() + pick(ends);
  const number = () => String(1 + Math.floor(random() * 99)).padStart(2, "0");
  const patterns = [
    () => word() + " " + stem(),
    () => stem() + number() + "_" + pick(tags),
    () => word() + "-" + pick(tags) + " " + number(),
    () => pick(textures) + " " + word(),
    () => stem() + "_" + pick(forms) + " " + number(),
    () => word() + pick(["", " " + number(), "-" + stem()]),
    () => pick(tags) + " " + word() + " v" + pick("23456789"),
    () => pick(textures) + pick(forms) + "_" + stem(),
  ];
  for (let attempt = 0; attempt < 12; attempt++) {
    const title = pick(patterns)();
    if (!recent.has(title)) return title;
  }
  let n = 1;
  while (recent.has("untitled_" + n)) n++;
  return "untitled_" + n;
}
