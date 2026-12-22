import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  createVault,
  decryptPayload,
  encryptPayload,
  EnvelopeCorruptError,
  InvalidPassphraseError,
  InvalidRecoveryKeyError,
  isEncryptedEnvelopeV1,
  rewrapWithNewPassphrase,
  RollbackDetectedError,
  setKdfIterationsForTest,
  unwrapWithPassphrase,
  unwrapWithRecoveryKey,
  VaultLockedError,
} from "./envelope";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_USER_ID = "22222222-2222-4222-8222-222222222222";
const PASS = "Sichere-Passphrase-2026!";
const NEW_PASS = "Neue-Stark-Passphrase-99!";
const EMAIL = "worker@example.test";

const SAMPLE_PAYLOAD = {
  shifts: [{ id: "s1", date: "2026-12-10", kind: "sick", hours: 4 }],
  jobs: [{ id: "j1", name: "Bäckerei", rate: 13.5 }],
  settings: { autoBackup: true, onboarded: true },
};

beforeEach(() => {
  // Fast PBKDF2 in unit tests; production minimum (>=600_000) is tested separately with override=null.
  setKdfIterationsForTest(1_000);
});

afterEach(() => {
  setKdfIterationsForTest(null);
});

describe("E2E crypto envelope (T-44)", () => {
  it("round-trips createVault -> encryptPayload -> decryptPayload with fresh random IVs and non-extractable DEK", async () => {
    const vault = await createVault({ userId: USER_ID, passphrase: PASS, accountEmail: EMAIL });
    expect(vault.dek.extractable).toBe(false);
    expect(vault.recoveryKey).toMatch(/^[A-Z2-7]{5}(-[A-Z2-7]{5}){10}$/);

    const env1 = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 1,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });
    const env2 = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 2,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    expect(isEncryptedEnvelopeV1(env1)).toBe(true);
    expect(env1.iv).not.toBe(env2.iv);
    expect(env1.ct).not.toBe(env2.ct);
    expect("shifts" in env1).toBe(false);
    expect(JSON.stringify(env1)).not.toContain("Bäckerei");

    const decrypted = await decryptPayload<typeof SAMPLE_PAYLOAD>({
      dek: vault.dek,
      userId: USER_ID,
      envelope: env1,
      expectedVaultId: vault.vaultId,
      minRev: 1,
    });
    expect(decrypted).toEqual(SAMPLE_PAYLOAD);

    // Unwrapping with passphrase yields a non-extractable DEK that decrypts the envelope
    const unwrapped = await unwrapWithPassphrase({
      envelope: env1,
      userId: USER_ID,
      passphrase: PASS,
    });
    expect(unwrapped.extractable).toBe(false);
    const decrypted2 = await decryptPayload<typeof SAMPLE_PAYLOAD>({
      dek: unwrapped,
      userId: USER_ID,
      envelope: env1,
    });
    expect(decrypted2).toEqual(SAMPLE_PAYLOAD);
  });

  it("rejects short passphrase, passphrase equal to email, and wrong passphrase on unwrap", async () => {
    await expect(
      createVault({ userId: USER_ID, passphrase: "short-11-ch" }),
    ).rejects.toBeInstanceOf(InvalidPassphraseError);

    await expect(
      createVault({ userId: USER_ID, passphrase: EMAIL, accountEmail: EMAIL }),
    ).rejects.toBeInstanceOf(InvalidPassphraseError);

    const vault = await createVault({ userId: USER_ID, passphrase: PASS });
    const env = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 1,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    await expect(
      unwrapWithPassphrase({
        envelope: env,
        userId: USER_ID,
        passphrase: "Wrong-Passphrase-2026!",
      }),
    ).rejects.toBeInstanceOf(InvalidPassphraseError);
  });

  it("unwraps with valid Recovery Key and catches single-character typo via SHA-256 checksum", async () => {
    const vault = await createVault({ userId: USER_ID, passphrase: PASS });
    const env = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 1,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    // Lowercase without dashes is accepted
    const dekFromRec = await unwrapWithRecoveryKey({
      envelope: env,
      userId: USER_ID,
      recoveryKey: vault.recoveryKey.toLowerCase().replace(/-/g, " "),
    });
    expect(dekFromRec.extractable).toBe(false);
    expect(await decryptPayload({ dek: dekFromRec, userId: USER_ID, envelope: env })).toEqual(
      SAMPLE_PAYLOAD,
    );

    // Flip one character in the recovery key -> checksum fails immediately
    const chars = vault.recoveryKey.split("");
    chars[0] = chars[0] === "A" ? "B" : "A";
    const typoKey = chars.join("");
    await expect(
      unwrapWithRecoveryKey({ envelope: env, userId: USER_ID, recoveryKey: typoKey }),
    ).rejects.toThrow(InvalidRecoveryKeyError);

    // Look-alike transcription (O->0, I->1, B->8) is normalized back:
    // 0/1/8 are outside the Base32 alphabet, checksum still guards typos.
    const confused = vault.recoveryKey.replace(/O/g, "0").replace(/I/g, "1").replace(/B/g, "8");
    const dekConfused = await unwrapWithRecoveryKey({
      envelope: env,
      userId: USER_ID,
      recoveryKey: confused,
    });
    expect(await decryptPayload({ dek: dekConfused, userId: USER_ID, envelope: env })).toEqual(
      SAMPLE_PAYLOAD,
    );
  });

  it("detects AAD tampering (user_id, vault_id, rev) and revision rollback", async () => {
    const vault = await createVault({ userId: USER_ID, passphrase: PASS });
    const env = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 5,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    // Wrong user_id breaks payload AAD
    await expect(
      decryptPayload({ dek: vault.dek, userId: OTHER_USER_ID, envelope: env }),
    ).rejects.toBeInstanceOf(EnvelopeCorruptError);

    // Wrong user_id also breaks wrap AAD
    await expect(
      unwrapWithPassphrase({ envelope: env, userId: OTHER_USER_ID, passphrase: PASS }),
    ).rejects.toBeInstanceOf(InvalidPassphraseError);

    // Tampered vault_id breaks payload AAD
    await expect(
      decryptPayload({
        dek: vault.dek,
        userId: USER_ID,
        envelope: { ...env, vault_id: "33333333-3333-4333-8333-333333333333" },
      }),
    ).rejects.toBeInstanceOf(EnvelopeCorruptError);

    // Tampered rev breaks payload AAD
    await expect(
      decryptPayload({
        dek: vault.dek,
        userId: USER_ID,
        envelope: { ...env, rev: 6 },
      }),
    ).rejects.toBeInstanceOf(EnvelopeCorruptError);

    // Rollback check (rev < minRev) and vault mismatch throw RollbackDetectedError
    await expect(
      decryptPayload({ dek: vault.dek, userId: USER_ID, envelope: env, minRev: 6 }),
    ).rejects.toBeInstanceOf(RollbackDetectedError);

    await expect(
      decryptPayload({
        dek: vault.dek,
        userId: USER_ID,
        envelope: env,
        expectedVaultId: "44444444-4444-4444-8444-444444444444",
      }),
    ).rejects.toBeInstanceOf(RollbackDetectedError);
  });

  it("rewrapWithNewPassphrase rotates passphrase without re-encrypting payload ct", async () => {
    const vault = await createVault({ userId: USER_ID, passphrase: PASS });
    const env = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 3,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    const rotated = await rewrapWithNewPassphrase({
      envelope: env,
      userId: USER_ID,
      currentPassphrase: PASS,
      newPassphrase: NEW_PASS,
      accountEmail: EMAIL,
    });

    expect(rotated.dek.extractable).toBe(false);
    expect(rotated.envelope.ct).toBe(env.ct);
    expect(rotated.envelope.iv).toBe(env.iv);
    expect(rotated.envelope.vault_id).toBe(env.vault_id);
    expect(rotated.envelope.wrappedDekRecovery).toEqual(env.wrappedDekRecovery);
    expect(rotated.envelope.kdf.salt).not.toBe(env.kdf.salt);
    expect(rotated.envelope.wrappedDek.ct).not.toBe(env.wrappedDek.ct);

    // Old passphrase no longer works; new passphrase and recovery key both work
    await expect(
      unwrapWithPassphrase({ envelope: rotated.envelope, userId: USER_ID, passphrase: PASS }),
    ).rejects.toBeInstanceOf(InvalidPassphraseError);

    const dekNew = await unwrapWithPassphrase({
      envelope: rotated.envelope,
      userId: USER_ID,
      passphrase: NEW_PASS,
    });
    expect(
      await decryptPayload({ dek: dekNew, userId: USER_ID, envelope: rotated.envelope }),
    ).toEqual(SAMPLE_PAYLOAD);

    // Also test recovery-key-based rewrap
    const recovered = await rewrapWithNewPassphrase({
      envelope: rotated.envelope,
      userId: USER_ID,
      recoveryKey: vault.recoveryKey,
      newPassphrase: PASS,
    });
    expect(recovered.envelope.ct).toBe(env.ct);
    const dekRecovered = await unwrapWithPassphrase({
      envelope: recovered.envelope,
      userId: USER_ID,
      passphrase: PASS,
    });
    expect(
      await decryptPayload({ dek: dekRecovered, userId: USER_ID, envelope: recovered.envelope }),
    ).toEqual(SAMPLE_PAYLOAD);
  });

  it("rejects envelopes with kdf.iter < 600_000 under production rules (override = null)", async () => {
    const vault = await createVault({ userId: USER_ID, passphrase: PASS });
    const envWithLowIter = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 1,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    // Restore strict production minimum (>= 600_000)
    setKdfIterationsForTest(null);
    expect(envWithLowIter.kdf.iter).toBe(1_000);
    expect(isEncryptedEnvelopeV1(envWithLowIter)).toBe(false);
    expect(
      isEncryptedEnvelopeV1({
        ...envWithLowIter,
        kdf: { ...envWithLowIter.kdf, iter: 599_999 },
      }),
    ).toBe(false);
    expect(
      isEncryptedEnvelopeV1({
        ...envWithLowIter,
        kdf: { ...envWithLowIter.kdf, iter: 600_000 },
      }),
    ).toBe(true);

    await expect(
      unwrapWithPassphrase({ envelope: envWithLowIter, userId: USER_ID, passphrase: PASS }),
    ).rejects.toBeInstanceOf(EnvelopeCorruptError);

    await expect(
      decryptPayload({ dek: vault.dek, userId: USER_ID, envelope: envWithLowIter }),
    ).rejects.toBeInstanceOf(EnvelopeCorruptError);
  });

  it("never leaks passphrase, recovery key, IV, ciphertext, or payload in error messages or causes", async () => {
    const vault = await createVault({ userId: USER_ID, passphrase: PASS });
    const env = await encryptPayload({
      dek: vault.dek,
      userId: USER_ID,
      vaultId: vault.vaultId,
      rev: 1,
      consentEpoch: 1,
      metadata: vault.metadata,
      payload: SAMPLE_PAYLOAD,
    });

    const badPass = "SecretWrongPassphrase-12345!";
    const badRec = "AAAAA-BBBBB-CCCCC-DDDDD-EEEEE-FFFFF-GGGGG-HHHHH-IIIII-JJJJJ-KKKKK";

    const errors: unknown[] = [
      await unwrapWithPassphrase({ envelope: env, userId: USER_ID, passphrase: badPass }).catch(
        (e) => e,
      ),
      await unwrapWithRecoveryKey({ envelope: env, userId: USER_ID, recoveryKey: badRec }).catch(
        (e) => e,
      ),
      await decryptPayload({ dek: vault.dek, userId: OTHER_USER_ID, envelope: env }).catch(
        (e) => e,
      ),
      await decryptPayload({ dek: vault.dek, userId: USER_ID, envelope: env, minRev: 99 }).catch(
        (e) => e,
      ),
      new VaultLockedError(),
    ];

    const forbidden = [badPass, PASS, badRec, vault.recoveryKey, env.iv, env.ct, "Bäckerei"];
    for (const err of errors) {
      expect(err).toBeInstanceOf(Error);
      const e = err as Error;
      expect(e.cause).toBeUndefined();
      const serialized = `${e.name} ${e.message}`;
      for (const secret of forbidden) {
        expect(serialized).not.toContain(secret);
      }
    }
  });
});
