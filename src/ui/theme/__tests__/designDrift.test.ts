// AC-2: `docs/DESIGN.md` frontmatter mirrors `tokens.ts`. Fails when a token color or font family
// is missing from the frontmatter, when the frontmatter holds a color that is not a token, or when
// radius and spacing drift. Change `tokens.ts` and `docs/DESIGN.md` in the same commit.
import { parse } from 'yaml';

import {
  color,
  galleryAlt,
  looks,
  neutral,
  radius,
  space,
  toggle,
  tutorial,
  type,
} from '../tokens';

// Node types are kept out of the app typecheck (they change timer types), so this test
// declares the two Node pieces it uses locally.
declare const __dirname: string;
const { readFileSync } = jest.requireActual<{
  readFileSync: (path: string, encoding: 'utf8') => string;
}>('fs');

const DESIGN_MD = `${__dirname}/../../../../docs/DESIGN.md`;
const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;
const PINNED_KEYS = ['name', 'description', 'colors', 'typography', 'radius', 'spacing'];

interface Frontmatter {
  colors?: Record<string, unknown>;
  typography?: { families?: Record<string, unknown> };
  radius?: unknown;
  spacing?: unknown;
  [key: string]: unknown;
}

function readFrontmatter(): Frontmatter {
  const text = readFileSync(DESIGN_MD, 'utf8');
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
  if (!match?.[1]) throw new Error('docs/DESIGN.md has no YAML frontmatter');
  return parse(match[1]) as Frontmatter;
}

/** Flattens nested token objects and arrays into `path.to.token` → lowercase hex. */
function flattenColors(node: unknown, prefix: string, out: Map<string, string>): void {
  if (typeof node === 'string') {
    if (HEX.test(node)) out.set(prefix, node.toLowerCase());
    return;
  }
  if (node && typeof node === 'object') {
    for (const [key, child] of Object.entries(node)) {
      flattenColors(child, prefix ? `${prefix}.${key}` : key, out);
    }
  }
}

function tokenColors(): Map<string, string> {
  const out = new Map<string, string>();
  flattenColors(
    {
      card: color.card,
      prism: color.prism,
      bomb: color.bomb,
      ui: color.ui,
      looks,
      galleryAlt,
      neutral,
      tutorial,
      toggle,
    },
    '',
    out,
  );
  return out;
}

describe('DESIGN.md frontmatter drift', () => {
  const front = readFrontmatter();
  const tokens = tokenColors();
  const doc = new Map(
    Object.entries(front.colors ?? {}).map(([k, v]) => [k, String(v).toLowerCase()]),
  );

  it('holds only the pinned keys', () => {
    expect(Object.keys(front).filter((k) => !PINNED_KEYS.includes(k))).toEqual([]);
  });

  it('lists every token color with the same value', () => {
    const missing = [...tokens].filter(([path]) => !doc.has(path)).map(([path]) => path);
    const changed = [...tokens]
      .filter(([path, hex]) => doc.has(path) && doc.get(path) !== hex)
      .map(([path, hex]) => `${path}: tokens ${hex}, DESIGN.md ${doc.get(path)}`);
    expect(missing).toEqual([]);
    expect(changed).toEqual([]);
  });

  it('holds no color that is not a token', () => {
    expect([...doc.keys()].filter((path) => !tokens.has(path))).toEqual([]);
  });

  it('names the same font families', () => {
    expect(front.typography?.families).toEqual({
      display: type.family.display.name,
      ui: type.family.ui.name,
    });
  });

  it('names the tutorial spotlight numbers in its Tutorial section (spec 0013 AC-8)', () => {
    const body = readFileSync(DESIGN_MD, 'utf8');
    const section = body.slice(body.indexOf('### Tutorial (spec 0013)'));
    expect(section.length).toBeGreaterThan(0);
    expect(section).toContain(`\`cutoutRadius\` ${tutorial.cutoutRadius}`);
    expect(section).toContain(`\`cutoutPad\` ${tutorial.cutoutPad}`);
    expect(section).toContain('`tutorial.scrim`');
  });

  it('names the Toggle numbers in its Toggle section (spec 0014 AC-3)', () => {
    const body = readFileSync(DESIGN_MD, 'utf8');
    const start = body.indexOf('### Toggle (spec 0014)');
    expect(start).toBeGreaterThan(-1);
    const section = body.slice(start, body.indexOf('\n### ', start + 1));
    expect(section).toContain(`\`trackWidth\` ${toggle.trackWidth}`);
    expect(section).toContain(`\`trackHeight\` ${toggle.trackHeight}`);
    expect(section).toContain(`\`thumbSize\` ${toggle.thumbSize}`);
    expect(section).toContain(`\`offOpacity\` ${toggle.offOpacity}`);
    expect(section).toContain('`toggle.onColor`');
  });

  it('holds the same radius and spacing numbers', () => {
    expect(front.radius).toEqual(radius);
    expect(front.spacing).toEqual([...space]);
  });
});
