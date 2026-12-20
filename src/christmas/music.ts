// Plays two public-domain carols with the Web Audio API, so there are no audio
// files to host: "Jingle Bells" (J. Pierpont, 1857) and "Deck the Halls"
// (Welsh traditional).

const BEATS_PER_MINUTE = 168;
const SECONDS_PER_BEAT = 60 / BEATS_PER_MINUTE;
const VOLUME = 0.22;

// Notes are queued this far ahead. Browsers slow timers in background tabs down
// to one per second, so this has to be comfortably longer than that.
const LOOKAHEAD_SECONDS = 2.5;
const TIMER_MS = 500;

interface Song {
  /** "note:beats" pairs, with bar lines for readability. */
  melody: string;
  /** One chord per half bar (two beats). */
  chords: string;
}

const JINGLE_BELLS_CHORUS_OPENING = `
  E5:1 E5:1 E5:2 | E5:1 E5:1 E5:2 | E5:1 G5:1 C5:1.5 D5:.5 | E5:4 |
  F5:1 F5:1 F5:1.5 F5:.5 | F5:1 E5:1 E5:1 E5:.5 E5:.5 |`;

const DECK_THE_HALLS_OPENING = `
  G5:1.5 F5:.5 E5:1 D5:1 | C5:1 D5:1 E5:1 C5:1 |`;

const DECK_THE_HALLS_REFRAIN = `
  D5:.5 E5:.5 F5:.5 D5:.5 E5:1.5 D5:.5 | C5:1 B4:1 C5:2 |`;

const PLAYLIST: Song[] = [
  {
    melody: `
      G4:1 E5:1 D5:1 C5:1 | G4:3 G4:.5 G4:.5 | G4:1 E5:1 D5:1 C5:1 | A4:4 |
      A4:1 F5:1 E5:1 D5:1 | B4:4 | G5:1 G5:1 F5:1 D5:1 | E5:4 |
      G4:1 E5:1 D5:1 C5:1 | G4:4 | G4:1 E5:1 D5:1 C5:1 | A4:3 A4:1 |
      A4:1 F5:1 E5:1 D5:1 | G5:1 G5:1 G5:1 G5:1 | A5:1 G5:1 F5:1 D5:1 | C5:2 G5:2 |
      ${JINGLE_BELLS_CHORUS_OPENING} E5:1 D5:1 D5:1 E5:1 | D5:2 G5:2 |
      ${JINGLE_BELLS_CHORUS_OPENING} G5:1 G5:1 F5:1 D5:1 | C5:4 |`,
    chords: `
      C C | C C | C C | F F | F F | G G | G G | C C |
      C C | C C | C C | F F | F F | C C | G G | C G |
      C C | C C | C C | C C | F F | C C | G G | G G |
      C C | C C | C C | C C | F F | C C | G G | C C |`,
  },
  {
    melody: `
      ${DECK_THE_HALLS_OPENING} ${DECK_THE_HALLS_REFRAIN}
      ${DECK_THE_HALLS_OPENING} ${DECK_THE_HALLS_REFRAIN}
      D5:1.5 E5:.5 F5:1 D5:1 | E5:1.5 F5:.5 G5:1 D5:1 |
      E5:.5 F#5:.5 G5:1 A5:.5 B5:.5 C6:1 | B5:1 A5:1 G5:2 |
      ${DECK_THE_HALLS_OPENING}
      A5:.5 A5:.5 A5:.5 A5:.5 G5:1.5 F5:.5 | E5:1 D5:1 C5:2 |`,
    chords: `
      C C | C C | G C | G C | C C | C C | G C | G C |
      G G | C G | C F | D G | C C | C C | F C | G C |`,
  },
];

const CHORD_NOTES: Record<string, string[]> = {
  C: ["C3", "G3", "C4", "E4"],
  D: ["D3", "A3", "D4", "F#4"],
  F: ["F3", "C4", "F4", "A4"],
  G: ["G2", "G3", "B3", "D4"],
};

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const toFrequency = (note: string): number => {
  const octave = Number(note.at(-1));
  const semitone = SEMITONES[note[0]] + (note.includes("#") ? 1 : 0);
  const fromA4 = semitone - SEMITONES.A + (octave - 4) * 12;
  return 440 * 2 ** (fromA4 / 12);
};

const splitTokens = (text: string): string[] =>
  text.split(/[\s|]+/).filter((token) => token !== "");

type Instrument = "bell" | "pluck" | "bass" | "sleigh";

export interface NoteEvent {
  beat: number;
  instrument: Instrument;
  frequency: number;
}

/** Flattens the playlist into one loop of notes, sorted by the beat they fall on. */
export const buildLoop = (): { events: NoteEvent[]; beats: number } => {
  const events: NoteEvent[] = [];
  let songStart = 0;

  PLAYLIST.forEach((song) => {
    let beat = songStart;
    splitTokens(song.melody).forEach((token) => {
      const [note, length] = token.split(":");
      events.push({ beat, instrument: "bell", frequency: toFrequency(note) });
      beat += Number(length);
    });

    splitTokens(song.chords).forEach((chord, i) => {
      const [bass, ...upper] = CHORD_NOTES[chord];
      const chordBeat = songStart + i * 2;
      events.push({ beat: chordBeat, instrument: "bass", frequency: toFrequency(bass) });
      upper.forEach((note) => {
        events.push({
          beat: chordBeat + 1,
          instrument: "pluck",
          frequency: toFrequency(note),
        });
      });
      [0, 1].forEach((offset) => {
        events.push({ beat: chordBeat + offset, instrument: "sleigh", frequency: 0 });
      });
    });

    songStart = beat + 4; // A bar of rest between songs
  });

  return { events: events.sort((a, b) => a.beat - b.beat), beats: songStart };
};

const PARTIALS: Record<
  Exclude<Instrument, "sleigh">,
  Array<{ type: OscillatorType; ratio: number; level: number; decay: number }>
> = {
  bell: [
    { type: "triangle", ratio: 1, level: 0.5, decay: 1.1 },
    { type: "sine", ratio: 2, level: 0.22, decay: 0.7 },
    { type: "sine", ratio: 5.4, level: 0.07, decay: 0.18 },
  ],
  pluck: [{ type: "triangle", ratio: 1, level: 0.13, decay: 0.28 }],
  bass: [{ type: "triangle", ratio: 1, level: 0.5, decay: 0.5 }],
};

const createNoise = (ctx: BaseAudioContext): AudioBuffer => {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.random() * 2 - 1;
  return buffer;
};

/** Connects the instruments to `output` and returns a function that queues one note. */
export const createBand = (ctx: BaseAudioContext, output: AudioNode) => {
  const noise = createNoise(ctx);

  const envelope = (time: number, level: number, decay: number): GainNode => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.exponentialRampToValueAtTime(level, time + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    gain.connect(output);
    return gain;
  };

  return ({ instrument, frequency }: NoteEvent, time: number): void => {
    if (instrument === "sleigh") {
      const source = ctx.createBufferSource();
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 7800;
      filter.Q.value = 2.5;
      source.connect(filter).connect(envelope(time, 0.16, 0.1));
      source.start(time);
      return;
    }

    PARTIALS[instrument].forEach(({ type, ratio, level, decay }) => {
      const oscillator = ctx.createOscillator();
      oscillator.type = type;
      oscillator.frequency.value = frequency * ratio;
      oscillator.connect(envelope(time, level, decay));
      oscillator.start(time);
      oscillator.stop(time + decay);
    });
  };
};

/**
 * Starts the music and returns a function that stops it. Call this from a click
 * handler: browsers refuse to play sound before the visitor has interacted.
 */
export const startMusic = (): (() => void) => {
  const ctx = new AudioContext();
  void ctx.resume();

  const master = ctx.createGain();
  master.gain.value = VOLUME;
  master.connect(ctx.destination);

  const playNote = createBand(ctx, master);
  const { events, beats } = buildLoop();
  let loopStart = ctx.currentTime + 0.1;
  let nextIndex = 0;

  const queueNotes = () => {
    const horizon = ctx.currentTime + LOOKAHEAD_SECONDS;
    for (;;) {
      const event = events[nextIndex];
      const time = loopStart + event.beat * SECONDS_PER_BEAT;
      if (time > horizon) return;
      // Skip notes that are already over, such as after the computer slept.
      if (time >= ctx.currentTime) playNote(event, time);

      nextIndex += 1;
      if (nextIndex === events.length) {
        nextIndex = 0;
        loopStart += beats * SECONDS_PER_BEAT;
      }
    }
  };

  queueNotes();
  const timerId = setInterval(queueNotes, TIMER_MS);

  return () => {
    clearInterval(timerId);
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    setTimeout(() => void ctx.close(), 500);
  };
};
