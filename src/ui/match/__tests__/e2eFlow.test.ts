// Spec 0004, build task 6: `e2e/match.yaml` stays runnable until #20 can run it on a dev build.
// It must parse as a Maestro flow (a header with `appId`, then a command list), and every `id`
// it targets must still be a `testID` in the app source, written out or as a template prefix
// such as `opponent-chip-${seat}`.
import { parseAllDocuments } from 'yaml';

// Node types are kept out of the app typecheck, so this test declares the Node pieces it uses.
declare const __dirname: string;
interface Dirent {
  name: string;
  isDirectory(): boolean;
}
const { readFileSync, readdirSync } = jest.requireActual<{
  readFileSync: (path: string, encoding: 'utf8') => string;
  readdirSync: (path: string, options: { withFileTypes: true }) => Dirent[];
}>('fs');

const ROOT = `${__dirname}/../../../..`;
const FLOW = `${ROOT}/e2e/match.yaml`;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(path);
    return entry.name.endsWith('.tsx') ? [path] : [];
  });
}

/** Every `id:` value anywhere in the command tree. */
function targetedIds(node: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(node)) {
    for (const item of node) targetedIds(item, out);
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'id' && typeof value === 'string') out.add(value);
      else targetedIds(value, out);
    }
  }
  return out;
}

/** Template testIDs such as `confirm-${confirm}-button`, as patterns (`confirm-.+-button`). */
function templateIds(source: string): RegExp[] {
  const found = source.matchAll(/testID(?:=\{|: )`([^`]*\$\{[^`]*)`/g);
  return [...found].map(([, body = '']) => {
    const pattern = body
      .split(/\$\{[^}]*\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.+');
    return new RegExp(`^${pattern}$`);
  });
}

function definedIn(source: string, id: string): boolean {
  if (source.includes(`testID="${id}"`) || source.includes(`testID: '${id}'`)) return true;
  // A template testID like `opponent-chip-${seat}` covers `opponent-chip-1`.
  const prefix = /^(.*-)\d+$/.exec(id)?.[1];
  if (prefix !== undefined && source.includes(`\`${prefix}\${`)) return true;
  return templateIds(source).some((pattern) => pattern.test(id));
}

describe('e2e/match.yaml', () => {
  const docs = parseAllDocuments(readFileSync(FLOW, 'utf8'));
  const [header, commands] = docs.map((d) => d.toJS() as unknown);

  it('parses as a Maestro flow: a header with appId, then a list of commands', () => {
    for (const doc of docs) expect(doc.errors).toEqual([]);
    expect(docs).toHaveLength(2);
    expect(header).toMatchObject({ appId: expect.any(String) });
    expect(Array.isArray(commands)).toBe(true);
    expect((commands as unknown[])[0]).toBe('launchApp');
  });

  it('targets only testIDs that exist in the app', () => {
    const source = sourceFiles(`${ROOT}/src`)
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    const ids = [...targetedIds(commands)];
    expect(ids.length).toBeGreaterThan(5);
    expect(ids.filter((id) => !definedIn(source, id))).toEqual([]);
  });
});

// Spec 0014 AC-9: the Settings flow and the shared skip subflow, held to the same rules.
describe.each(['e2e/settings.yaml', 'e2e/subflows/skip-tutorial.yaml'])('%s', (path) => {
  const docs = parseAllDocuments(readFileSync(`${ROOT}/${path}`, 'utf8'));
  const [header, commands] = docs.map((d) => d.toJS() as unknown);

  it('parses as a Maestro flow: a header with appId, then a list of commands', () => {
    for (const doc of docs) expect(doc.errors).toEqual([]);
    expect(docs).toHaveLength(2);
    expect(header).toMatchObject({ appId: expect.any(String) });
    expect(Array.isArray(commands)).toBe(true);
  });

  it('targets only testIDs that exist in the app', () => {
    const source = sourceFiles(`${ROOT}/src`)
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    const ids = [...targetedIds(commands)];
    expect(ids.filter((id) => !definedIn(source, id))).toEqual([]);
  });
});
