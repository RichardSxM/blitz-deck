// Spec 0009 AC-5: the clock offset comes from the shortest of 5 UI to JS round trips.
import { CALIBRATION_TRIPS, calibrateUiClock, offsetFromTrips } from '../uiClock';

describe('offsetFromTrips', () => {
  it('uses the midpoint of the shortest trip', () => {
    const offset = offsetFromTrips([
      { sentMs: 100, uiMs: 30, receivedMs: 140 }, // 40 ms trip
      { sentMs: 200, uiMs: 105, receivedMs: 210 }, // 10 ms trip: midpoint 205, UI 105
      { sentMs: 300, uiMs: 190, receivedMs: 330 },
    ]);
    expect(offset).toBe(100);
  });

  it('is 0 with no trips', () => {
    expect(offsetFromTrips([])).toBe(0);
  });
});

describe('calibrateUiClock', () => {
  it('takes the trips one after another and reports once', async () => {
    const done = jest.fn();
    calibrateUiClock(done);
    // The worklets mock runs both hops on the one JS clock, a little later: the offset is about 0.
    for (let i = 0; i < 50 && done.mock.calls.length === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(done).toHaveBeenCalledTimes(1);
    expect(Math.abs(done.mock.calls[0][0] as number)).toBeLessThan(5);
    expect(CALIBRATION_TRIPS).toBe(5);
  });
});
