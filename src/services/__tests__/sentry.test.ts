// Spec 0004, AC-14: a match breaking error reaches Sentry with the seed, setup and engine version
// as context and the full move list as a JSON attachment, so the match replays exactly. Nothing
// else from the match (hands, names, the view) rides along.
import * as Sentry from '@sentry/react-native';

import { reportError, reportMatchError } from '../sentry';

const capture = Sentry.captureException as jest.Mock;

const moves = [
  { type: 'play', seat: 0, cards: [12], at: 1200 },
  { type: 'settle', at: 1800 },
];
const match = {
  where: 'apply',
  seed: 4242,
  setup: { seats: 4, preset: 'classic' },
  engineVersion: 3,
  moves,
};

beforeEach(() => {
  capture.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('reportMatchError', () => {
  it('sends the error itself, tagged with the match area and where it broke', () => {
    const error = new Error('illegal move');
    reportMatchError(error, match);

    expect(capture).toHaveBeenCalledTimes(1);
    const [sent, hint] = capture.mock.calls[0] as [Error, { captureContext: { tags: unknown } }];
    expect(sent).toBe(error);
    expect(hint.captureContext.tags).toEqual({ area: 'match', where: 'apply' });
  });

  it('carries only the seed, setup, engine version and move count as context', () => {
    reportMatchError(new Error('boom'), match);
    const [, hint] = capture.mock.calls[0] as [
      Error,
      { captureContext: { contexts: Record<string, unknown> } },
    ];
    expect(hint.captureContext.contexts).toEqual({
      match: {
        seed: 4242,
        setup: JSON.stringify(match.setup),
        engineVersion: 3,
        moveCount: 2,
      },
    });
  });

  it('attaches the full move list as JSON that parses back to the same moves', () => {
    reportMatchError(new Error('boom'), match);
    const [, hint] = capture.mock.calls[0] as [
      Error,
      { attachments: { filename: string; data: string; contentType: string }[] },
    ];
    expect(hint.attachments).toHaveLength(1);
    const [file] = hint.attachments;
    expect(file?.filename).toBe('match-4242-moves.json');
    expect(file?.contentType).toBe('application/json');
    expect(JSON.parse(file?.data ?? 'null')).toEqual(moves);
  });

  it('still reports a match that broke before any move, with an empty list', () => {
    reportMatchError(new Error('deal failed'), { ...match, where: 'start', moves: [] });
    const [, hint] = capture.mock.calls[0] as [
      Error,
      {
        captureContext: { contexts: { match: { moveCount: number } } };
        attachments: { data: string }[];
      },
    ];
    expect(hint.captureContext.contexts.match.moveCount).toBe(0);
    expect(hint.attachments[0]?.data).toBe('[]');
  });
});

describe('reportError', () => {
  it('passes an Error through with its tags', () => {
    const error = new Error('font failed');
    reportError(error, { area: 'match', where: 'render' });
    expect(capture).toHaveBeenCalledWith(error, { tags: { area: 'match', where: 'render' } });
  });

  it('wraps a thrown non Error value so Sentry still gets an Error with its text', () => {
    reportError('sprite missing', { area: 'effects' });
    const [sent] = capture.mock.calls[0] as [Error];
    expect(sent).toBeInstanceOf(Error);
    expect(sent.message).toBe('sprite missing');
  });
});
