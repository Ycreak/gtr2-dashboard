// ==========================================
// 8-BIT MUSIC
// An original, bouncy chiptune played with the Web Audio API.
// No audio files: every note is generated in the browser, so it also works offline.
// ==========================================

type Note = number | null; // MIDI note number, or a rest

interface Song {
  bpm: number;
  lead: Note[]; // eighth notes
  bass: Note[]; // eighth notes, same length as lead
  drums: string; // one char per eighth: k = kick, s = snare, h = hat, . = rest
}

// Bass helper: "oom-pah" bar for a chord root.
const oomPah = (root: number): Note[] => [root, null, root + 7, null, root + 12, null, root + 7, null];

const RACE_THEME: Song = {
  bpm: 152,
  lead: [
    // A: bouncy hook
    76, 79, 84, 79, 81, null, 79, 76,
    77, 76, 74, null, 72, 74, 76, null,
    76, 79, 84, 86, 88, 86, 84, 79,
    81, 79, 77, 74, 72, null, null, null,
    // B: climbing answer
    69, 72, 77, 72, 74, null, 72, 69,
    71, 74, 79, 74, 76, null, 74, 71,
    72, 76, 79, 84, 83, 79, 76, 74,
    72, null, 79, null, 72, null, null, null,
  ],
  bass: [
    ...oomPah(36), ...oomPah(43), ...oomPah(36), ...oomPah(43),
    ...oomPah(41), ...oomPah(43), ...oomPah(36), ...oomPah(43),
  ],
  drums: "k.h.s.h.".repeat(8),
};

const KERSJES_FANFARE: Song = {
  bpm: 168,
  lead: [
    72, 76, 79, 84, 88, 84, 79, 76,
    77, 81, 84, 89, 93, 89, 84, 81,
    79, 83, 86, 91, 95, 91, 86, 83,
    96, null, 96, 96, 96, null, null, null,
  ],
  bass: [...oomPah(36), ...oomPah(41), ...oomPah(43), ...oomPah(36)],
  drums: "khshkhsh".repeat(3) + "kkkks.s.",
};

const midiToHz = (note: number) => 440 * Math.pow(2, (note - 69) / 12);

export class ChiptunePlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: number | null = null;
  private step = 0;
  private nextTime = 0;
  private song: Song = RACE_THEME;
  private pendingSong: Song | null = null;

  get playing(): boolean {
    return this.timer !== null;
  }

  /** Must be called from a click or tap: browsers block sound until the user interacts. */
  start(): void {
    if (this.playing) return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.18;
      this.master.connect(this.ctx.destination);
      this.noise = this.makeNoise(this.ctx);
    }
    void this.ctx.resume();
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stop(): void {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.ctx?.suspend();
  }

  /** Switch between the normal theme and the fanfare; takes effect at the end of the loop. */
  setFanfare(on: boolean): void {
    const wanted = on ? KERSJES_FANFARE : RACE_THEME;
    if (wanted !== this.song) this.pendingSong = wanted;
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    while (this.nextTime < ctx.currentTime + 0.12) {
      if (this.step === 0 && this.pendingSong) {
        this.song = this.pendingSong;
        this.pendingSong = null;
      }
      const eighth = 60 / this.song.bpm / 2;
      const lead = this.song.lead[this.step];
      const bass = this.song.bass[this.step];
      const drum = this.song.drums[this.step];

      if (lead !== null) this.tone("square", lead, this.nextTime, eighth * 0.85, 0.35);
      if (bass !== null) this.tone("triangle", bass, this.nextTime, eighth * 0.9, 0.6);
      if (drum && drum !== ".") this.drum(drum, this.nextTime);

      this.nextTime += eighth;
      this.step = (this.step + 1) % this.song.lead.length;
    }
  }

  private tone(type: OscillatorType, note: number, at: number, length: number, volume: number): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToHz(note), at);
    gain.gain.setValueAtTime(volume, at);
    gain.gain.setValueAtTime(volume, at + length * 0.7);
    gain.gain.linearRampToValueAtTime(0, at + length);
    osc.connect(gain).connect(this.master!);
    osc.start(at);
    osc.stop(at + length + 0.02);
  }

  private drum(kind: string, at: number): void {
    const ctx = this.ctx!;
    if (kind === "k") {
      // Kick: a quick pitch drop on a square wave, NES style.
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(160, at);
      osc.frequency.exponentialRampToValueAtTime(40, at + 0.08);
      gain.gain.setValueAtTime(0.35, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.1);
      osc.connect(gain).connect(this.master!);
      osc.start(at);
      osc.stop(at + 0.12);
      return;
    }
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = this.noise;
    filter.type = "highpass";
    filter.frequency.value = kind === "h" ? 7000 : 1500;
    const length = kind === "h" ? 0.03 : 0.12;
    gain.gain.setValueAtTime(kind === "h" ? 0.12 : 0.3, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    src.connect(filter).connect(gain).connect(this.master!);
    src.start(at);
    src.stop(at + length + 0.02);
  }

  private makeNoise(ctx: AudioContext): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }
}
