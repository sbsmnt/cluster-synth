import { ClusterVoice, BLOCK } from "./voice.js";
import { Effects } from "./effects.js";
import { Sequencer } from "./sequencer.js";

// One Web Audio quantum (128 frames) is four 32-frame firmware blocks.
class ClusterProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voice = new ClusterVoice({ soft: true });
    this.effects = new Effects();
    this.run = 0; // tells messages of this playback from late ones of the last
    this.now = 0;
    this.sequencer = new Sequencer(
      this.voice,
      (step) => this.port.postMessage({ run: this.run, step }),
      (wait) => this.port.postMessage({ run: this.run, tick: (this.now + wait) / sampleRate }),
    );
    this.used = BLOCK;
    this.port.onmessage = ({ data }) => {
      if (data.midi) this.voice.midi(...data.midi);
      if (data.params) for (const id in data.params) {
        this.sequencer.set(id, data.params[id]);
        this.effects.set(id, data.params[id]);
      }
      if (data.steps) this.sequencer.setPattern(data.steps, data.swing);
      if (data.clock) this.sequencer.clock(...data.clock);
      if (data.play) {
        this.run = data.run;
        if (data.play === "follow") this.sequencer.follow();
        else this.sequencer.play({ leading: data.play === "lead" });
      }
      if (data.play === false) this.sequencer.stop();
    };
  }
  process(_, [output]) {
    const [first, second] = output, { left, right } = this.effects;
    for (let i = 0; i < first.length; ) {
      if (this.used === BLOCK) {
        this.now = currentFrame + i;
        this.sequencer.tick();
        this.voice.render();
        this.effects.bpm = this.voice.p.bpm; // may follow a MIDI clock
        this.effects.process(this.voice.out);
        this.used = 0;
      }
      const n = Math.min(BLOCK - this.used, first.length - i);
      for (let j = 0; j < n; j++) {
        first[i] = left[this.used];
        second[i++] = right[this.used++];
      }
    }
    return true;
  }
}
registerProcessor("cobalt-cluster", ClusterProcessor);
