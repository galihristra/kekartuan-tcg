import { describe, expect, it } from 'vitest';
import {
  isRegisterRequested,
  shouldAutoOpenRegistration,
} from './selfRegistration';

describe('isRegisterRequested', () => {
  it('is off when the param is absent', () => {
    expect(isRegisterRequested(null)).toBe(false);
  });

  it.each(['', 'true', '1', 'TRUE', 'yes'])('opens for %j', (v) => {
    expect(isRegisterRequested(v)).toBe(true);
  });

  it.each(['false', '0', 'no', ' False '])('stays closed for %j', (v) => {
    expect(isRegisterRequested(v)).toBe(false);
  });
});

describe('shouldAutoOpenRegistration', () => {
  const base = {
    requested: true,
    isAdmin: false,
    alreadyRegistered: false,
    registrationOpen: true,
  };

  it('opens for a new participant on an open event', () => {
    expect(shouldAutoOpenRegistration(base)).toBe(true);
  });

  it('does not open for someone already registered', () => {
    expect(
      shouldAutoOpenRegistration({ ...base, alreadyRegistered: true }),
    ).toBe(false);
  });

  it('does not open for organizers', () => {
    expect(shouldAutoOpenRegistration({ ...base, isAdmin: true })).toBe(false);
  });

  it('does not open once registration has closed', () => {
    expect(
      shouldAutoOpenRegistration({ ...base, registrationOpen: false }),
    ).toBe(false);
  });

  it('does not open without the param', () => {
    expect(shouldAutoOpenRegistration({ ...base, requested: false })).toBe(
      false,
    );
  });
});
