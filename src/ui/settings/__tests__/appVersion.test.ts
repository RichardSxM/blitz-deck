// Spec 0014 AC-7: the version line's wording.
import { appVersionLabel } from '../appVersion';

describe('appVersionLabel', () => {
  it('shows the version and the build', () => {
    expect(
      appVersionLabel({ version: '1.0.0', build: '42', isExpoGo: false, isE2eBuild: false }),
    ).toBe('Blitz Deck 1.0.0 (build 42)');
  });

  it('leaves the build out when it is unknown', () => {
    expect(
      appVersionLabel({ version: '1.0.0', build: null, isExpoGo: false, isE2eBuild: false }),
    ).toBe('Blitz Deck 1.0.0');
  });

  it('leaves the build out in Expo Go, where it would be Expo Go’s own', () => {
    expect(
      appVersionLabel({ version: '1.0.0', build: '310', isExpoGo: true, isE2eBuild: false }),
    ).toBe('Blitz Deck 1.0.0');
  });

  it('reads just the name with no version', () => {
    expect(
      appVersionLabel({ version: null, build: '42', isExpoGo: false, isE2eBuild: false }),
    ).toBe('Blitz Deck');
  });
});
