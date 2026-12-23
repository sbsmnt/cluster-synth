// Drives the original Cobalt voice from an event script on stdin:
//   P block id value | M block status a b | E blocks bpm
// and writes raw float32 mono to stdout. Built by compare.mjs.
#include <cstdio>
#include <vector>
#include "synth_voice.h"
struct Ev { char kind; int block, a, b, c; };
int main() {
  std::vector<Ev> events; Ev e; int blocks = 0, bpm = 120;
  while (std::scanf(" %c", &e.kind) == 1) {
    e.c = 0;
    if (e.kind == 'E') { if (std::scanf("%d %d", &blocks, &bpm) != 2) return 1; break; }
    if (std::scanf("%d %d %d", &e.block, &e.a, &e.b) != 3) return 1;
    if (e.kind == 'M' && std::scanf("%d", &e.c) != 1) return 1;
    events.push_back(e);
  }
  static synth_voice s; synth_init(&s);
  synth_event(&s, SYN_ON, 1); synth_event(&s, SYN_ENGINE, 1);
  size_t at = 0;
  for (int b = 0; b < blocks; b++) {
    for (; at < events.size() && events[at].block == b; at++) {
      const Ev& v = events[at];
      if (v.kind == 'P') synth_event(&s, v.a, v.b);
      else { uint8_t m[5] = {(uint8_t)v.a, (uint8_t)v.b, (uint8_t)v.c, 0, 3}; synth_midi(&s, m); }
    }
    synth_render(&s, 32, (float)bpm); synth_output_gain(&s, 32);
    std::fwrite(s.left, 4, 32, stdout);
  }
}
