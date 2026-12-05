// Spec 0012 AC-18: every bundled sound is credited, every credit points at a real file, every
// license is CC0, and each SFX matches the format and length caps.
import { CUE_IDS, cueEntry } from '../cues';

// Node types are kept out of the app typecheck (as in designDrift.test.ts), so this test
// declares the Node pieces it uses locally.
declare const __dirname: string;
interface WavBuffer {
  toString(encoding: 'ascii', start: number, end: number): string;
  readUInt16LE(offset: number): number;
  readUInt32LE(offset: number): number;
}
const fs = jest.requireActual<{
  readFileSync: ((file: string, encoding: 'utf8') => string) & ((file: string) => WavBuffer);
  readdirSync: (dir: string) => string[];
  existsSync: (file: string) => boolean;
}>('fs');

const ROOT = `${__dirname}/../../../../assets/sounds`;
const CREDITS = fs.readFileSync(`${ROOT}/CREDITS.md`, 'utf8');

interface Credit {
  file: string;
  license: string;
}

function credits(): Credit[] {
  return CREDITS.split('\n')
    .filter((line) => /^\|\s*(sfx|music)\//.test(line))
    .map((line) => {
      const cells = line.split('|').map((c) => c.trim());
      return { file: cells[1] ?? '', license: cells[5] ?? '' };
    });
}

function filesOnDisk(): string[] {
  return ['sfx', 'music'].flatMap((dir) => {
    const full = `${ROOT}/${dir}`;
    if (!fs.existsSync(full)) return [];
    return fs
      .readdirSync(full)
      .filter((f) => !f.startsWith('.'))
      .map((f) => `${dir}/${f}`);
  });
}

describe('sound credits', () => {
  it('lists every file on disk', () => {
    const listed = new Set(credits().map((c) => c.file));
    expect(filesOnDisk().filter((f) => !listed.has(f))).toEqual([]);
  });

  it('lists no file that is missing on disk', () => {
    const present = new Set(filesOnDisk());
    expect(
      credits()
        .map((c) => c.file)
        .filter((f) => !present.has(f)),
    ).toEqual([]);
  });

  it('is CC0 for every file', () => {
    expect(credits().filter((c) => c.license !== 'CC0')).toEqual([]);
  });
});

describe('the SFX files', () => {
  it('has one file per cue, 37 in all', () => {
    expect(CUE_IDS).toHaveLength(37);
    const sfx = filesOnDisk().filter((f) => f.startsWith('sfx/'));
    expect(sfx.sort()).toEqual(CUE_IDS.map((id) => `sfx/${id}.wav`).sort());
  });

  it.each(CUE_IDS)('%s is mono 44.1 kHz 16 bit WAV within its length cap', (id) => {
    const buf = fs.readFileSync(`${ROOT}/sfx/${id}.wav`);
    expect(buf.toString('ascii', 0, 4)).toBe('RIFF');
    expect(buf.toString('ascii', 8, 12)).toBe('WAVE');
    expect(buf.readUInt16LE(20)).toBe(1); // PCM
    expect(buf.readUInt16LE(22)).toBe(1); // mono
    expect(buf.readUInt32LE(24)).toBe(44100);
    expect(buf.readUInt16LE(34)).toBe(16);
    const seconds = buf.readUInt32LE(40) / 2 / 44100;
    const kind = cueEntry(id).kind;
    const cap = kind === 'loop' ? 2 : kind === 'stinger' ? 2.5 : 1;
    expect(seconds).toBeLessThanOrEqual(cap + 0.001);
    expect(seconds).toBeGreaterThan(0);
  });
});

describe('the music files (AC-18)', () => {
  it('has the two loops and nothing else', () => {
    expect(filesOnDisk().filter((f) => f.startsWith('music/'))).toEqual(
      expect.arrayContaining(['music/menu.m4a', 'music/match.m4a']),
    );
    expect(filesOnDisk().filter((f) => f.startsWith('music/'))).toHaveLength(2);
  });

  it.each(['menu', 'match'])('%s is an MPEG 4 audio file', (name) => {
    const buf = fs.readFileSync(`${ROOT}/music/${name}.m4a`);
    expect(buf.toString('ascii', 4, 8)).toBe('ftyp');
    expect(buf.toString('ascii', 8, 11)).toBe('M4A');
  });
});
