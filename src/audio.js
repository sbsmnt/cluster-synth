import workletUrl from "./worklet.js?worker&url";

// The page's side of the synth: starts Web Audio on the first gesture and passes messages
// to the worklet. React reads `state` and `step` through subscribe().
export class Audio {
  state = { status: "idle", error: "", playing: false };
  step = -1;
  analyser = null;
  params = {};
  pattern = { steps: [null], swing: 0 };
  #listeners = new Set();
  #node = null;
  #context = null;
  #starting = null;
  #run = 0;
  #offset = null;
  onTick = () => {}; // MIDI clock: called with the performance.now() time of each tick

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  #set(change) {
    this.state = { ...this.state, ...change };
    this.#tell();
  }
  #tell() {
    for (const listener of this.#listeners) listener();
  }

  start() {
    if (this.#context?.state === "suspended") this.#context.resume();
    return (this.#starting ??= this.#open().catch((error) => {
      this.#starting = null;
      this.#set({ status: "failed", error: error.message, playing: false });
      return false;
    }));
  }
  async #open() {
    if (!window.AudioWorkletNode) throw new Error("Open the page over https or localhost to hear it.");
    // Created before any await, so the click that started it counts as the gesture.
    const context = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
    const resumed = context.resume();
    await context.audioWorklet.addModule(workletUrl);
    const node = new AudioWorkletNode(context, "cobalt-cluster", { numberOfInputs: 0, outputChannelCount: [2] });
    node.port.onmessage = ({ data }) => {
      if (!this.state.playing || data.run !== this.#run) return;
      if (data.tick !== undefined) return this.onTick(this.#wallTime(data.tick));
      this.step = data.step;
      this.#tell();
    };
    node.onprocessorerror = () => this.#set({ status: "failed", error: "The audio engine stopped. Reload the page.", playing: false });
    this.analyser = new AnalyserNode(context, { fftSize: 4096 });
    node.connect(this.analyser).connect(context.destination);
    node.port.postMessage({ params: this.params, ...this.pattern });
    this.#context = context;
    this.#node = node;
    await resumed;
    this.#set({ status: "on", error: "" });
    return true;
  }

  // When a moment of audio time is heard, on the clock Web MIDI uses. Single readings
  // wobble, so the offset between the two clocks is averaged.
  #wallTime(time) {
    const c = this.#context, { contextTime, performanceTime } = c.getOutputTimestamp?.() ?? {};
    const now = contextTime ? performanceTime - contextTime * 1000
      : performance.now() - (c.currentTime - (c.outputLatency || c.baseLatency || 0)) * 1000;
    if (this.#offset === null || Math.abs(now - this.#offset) > 20) this.#offset = now;
    else this.#offset += (now - this.#offset) * 0.05;
    return this.#offset + time * 1000;
  }

  setParams(params) {
    const changed = Object.fromEntries(Object.entries(params).filter(([id, v]) => this.params[id] !== v));
    this.params = params;
    if (Object.keys(changed).length) this.#node?.port.postMessage({ params: changed });
  }
  setPattern(steps, swing) {
    this.pattern = { steps, swing };
    this.#node?.port.postMessage(this.pattern);
  }
  // Waiting on one promise keeps note on and note off in order while audio starts.
  midi = (...message) => this.start().then((ok) => ok && this.#node.port.postMessage({ midi: message }));
  audition(note, velocity = 100) {
    this.midi(0x90, note, velocity).then(() => setTimeout(() => this.midi(0x80, note, 0), 140));
  }
  /** mode: "alone", "lead" (send ticks) or "follow" (wait for clock()). Needs start() first. */
  play(mode = "alone") {
    if (this.state.status !== "on") return;
    this.step = -1;
    this.#set({ playing: true });
    this.#node.port.postMessage({ play: mode, run: ++this.#run });
  }
  stop = () => {
    if (!this.state.playing) return;
    this.step = -1;
    this.#set({ playing: false });
    this.#node.port.postMessage({ play: false });
  };
  clock(step, bpm) {
    this.#node?.port.postMessage({ clock: [step, bpm] });
  }
}
