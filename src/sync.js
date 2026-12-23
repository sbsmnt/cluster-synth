// MIDI devices and clock sync. It runs in one direction at a time and never echoes a clock.
import { Follower } from "./follower.js";

const LOST = 800; // ms without a tick before the clock counts as gone

export class Sync {
  // route: "" for the internal clock, "in:<id>" to follow an input, "out:<id>" to send to an output
  state = { access: null, denied: false, inputs: [], outputs: [], route: "", tempo: null, message: "" };
  #listeners = new Set();
  #port = null;
  #follower = null;
  #unlisten = () => {};
  #timer = null;
  #sending = false;
  #last = 0;
  #busy = false;

  constructor(audio) {
    this.audio = audio;
    audio.onTick = (when) => this.#tick(when);
    // However playback ends, the devices that follow must stop too.
    audio.subscribe(() => { if (!audio.state.playing) this.#halt(); });
  }
  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
  #set(change) {
    this.state = { ...this.state, ...change };
    for (const listener of this.#listeners) listener();
  }
  say = (message) => this.#set({ message });

  connect = async () => {
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      const list = (ports, kind) => [...ports.values()].filter((p) => p.state !== "disconnected").map((p) => [p.id, p.name || `MIDI ${kind}`]);
      const refresh = () => {
        this.#set({ inputs: list(access.inputs, "input"), outputs: list(access.outputs, "output") });
        if (this.#port?.state === "disconnected") {
          this.setRoute("");
          this.say("The MIDI clock device was disconnected. Using the internal clock.");
        }
      };
      access.onstatechange = refresh;
      refresh();
      this.#set({ access, denied: false });
      return this.state.inputs[0]?.[0];
    } catch {
      this.#set({ denied: true });
    }
  };

  setRoute = async (route) => {
    this.audio.stop();
    this.#unlisten();
    this.#unlisten = () => {};
    clearTimeout(this.#timer);
    this.#port = this.#follower = null;
    this.#set({ route, tempo: null, message: "" });
    if (!route) return;
    const input = route.startsWith("in:"), { access } = this.state;
    const port = (input ? access.inputs : access.outputs).get(route.slice(route.indexOf(":") + 1));
    try {
      // Choosing a device counts as the click that browsers want before audio starts.
      const [ready] = await Promise.all([this.audio.start(), port.open()]);
      if (this.state.route !== route) return;
      this.#port = port;
      if (!ready || !input) return;
      const follower = (this.#follower = new Follower({
        start: () => { this.#set({ message: "" }); this.audio.play("follow"); },
        stop: () => { clearTimeout(this.#timer); this.audio.stop(); },
        tempo: (tempo) => this.state.tempo !== tempo && this.#set({ tempo }),
        step: (step, bpm) => this.audio.clock(step, bpm),
      }));
      const receive = ({ data, timeStamp }) => {
        follower.receive(data, timeStamp);
        if (!follower.active || ![0xf8, 0xfa, 0xfb].includes(data[0])) return;
        clearTimeout(this.#timer);
        this.#timer = setTimeout(() => {
          follower.halt();
          this.say("The MIDI clock stopped arriving. Waiting for Start.");
        }, LOST);
      };
      port.addEventListener("midimessage", receive);
      this.#unlisten = () => port.removeEventListener("midimessage", receive);
    } catch {
      if (this.state.route !== route) return;
      this.setRoute("");
      this.say("That MIDI device could not be opened. Another app may be using it.");
    }
  };

  toggle = async () => {
    const { audio } = this;
    if (this.#follower) {
      if (this.#follower.active) this.#follower.halt();
      else this.say("Press Play on the device that sends the clock.");
      return;
    }
    if (audio.state.playing) return audio.stop();
    if (this.#busy) return;
    this.#busy = true;
    const { route } = this.state;
    const ready = await audio.start();
    this.#busy = false;
    if (ready && route === this.state.route) audio.play(this.#port ? "lead" : "alone");
  };

  #tick(when) {
    if (!this.#port) return;
    try {
      if (!this.#sending) this.#port.send([0xfa], when);
      this.#sending = true;
      this.#port.send([0xf8], when);
      this.#last = when;
    } catch {
      this.setRoute("");
      this.say("Sending the MIDI clock failed. Using the internal clock.");
    }
  }
  #halt() {
    if (!this.#sending) return;
    this.#sending = false;
    try {
      // Chrome cannot take back ticks it already has, so Stop goes right after the last one.
      this.#port.send([0xfc], Math.max(this.#last, performance.now()));
    } catch {
      // The device is gone.
    }
  }
}
