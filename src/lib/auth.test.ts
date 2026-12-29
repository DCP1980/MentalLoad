import { afterEach, describe, expect, it } from "vitest";
import { householdPassphrase, isPassphraseConfigured, passphraseMatches } from "./auth";

const originalUnlockKey = process.env.HOUSEHOLD_UNLOCK_KEY;
const originalPassphrase = process.env.HOUSEHOLD_PASSPHRASE;

afterEach(() => {
  if (originalUnlockKey === undefined) delete process.env.HOUSEHOLD_UNLOCK_KEY;
  else process.env.HOUSEHOLD_UNLOCK_KEY = originalUnlockKey;
  if (originalPassphrase === undefined) delete process.env.HOUSEHOLD_PASSPHRASE;
  else process.env.HOUSEHOLD_PASSPHRASE = originalPassphrase;
});

describe("household unlock secret", () => {
  it("prefers HOUSEHOLD_UNLOCK_KEY when both variables are set", async () => {
    process.env.HOUSEHOLD_UNLOCK_KEY = "published-unlock-key";
    process.env.HOUSEHOLD_PASSPHRASE = "local-fallback-phrase";
    expect(householdPassphrase()).toBe("published-unlock-key");
    expect(isPassphraseConfigured()).toBe(true);
    expect(await passphraseMatches("published-unlock-key")).toBe(true);
    expect(await passphraseMatches("local-fallback-phrase")).toBe(false);
  });

  it("falls back to HOUSEHOLD_PASSPHRASE for local runs", async () => {
    delete process.env.HOUSEHOLD_UNLOCK_KEY;
    process.env.HOUSEHOLD_PASSPHRASE = "local-fallback-phrase";
    expect(householdPassphrase()).toBe("local-fallback-phrase");
    expect(await passphraseMatches("local-fallback-phrase")).toBe(true);
  });

  it("fails closed when neither variable is set", async () => {
    delete process.env.HOUSEHOLD_UNLOCK_KEY;
    delete process.env.HOUSEHOLD_PASSPHRASE;
    expect(householdPassphrase()).toBe("");
    expect(isPassphraseConfigured()).toBe(false);
    expect(await passphraseMatches("anything")).toBe(false);
  });
});
