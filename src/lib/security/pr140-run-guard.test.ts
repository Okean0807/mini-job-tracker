import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// BL-9: pr140_run.sh drops roles/creates databases, so it must refuse (exit 3) outside the isolated cluster of
// f1_isolated_run.sh. A bash test with a stubbed `psql` in PATH (records every call) is used because the guard
// is shell logic; no PostgreSQL is needed. Not a CI database test.
const SCRIPT = "scripts/db-tests/pr140_run.sh";
const cleanup: string[] = [];

function sandbox(dataDirectory = "") {
  const dir = mkdtempSync(join(tmpdir(), "pr140guard-"));
  cleanup.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  const log = join(dir, "psql.log");
  writeFileSync(
    join(bin, "psql"),
    `#!/usr/bin/env bash\necho "$*" >> "${log}"\nif [[ "$*" == *data_directory* ]]; then echo "${dataDirectory}"; fi\n`,
  );
  chmodSync(join(bin, "psql"), 0o755);
  return { dir, bin, log };
}

function run(env: Record<string, string>, bin: string) {
  return spawnSync("bash", [SCRIPT], {
    env: { PATH: `${bin}:${process.env["PATH"]}`, HOME: process.env["HOME"] ?? "/", ...env },
    encoding: "utf8",
  });
}

/** Fake run dir /tmp/f1run-XXXX with marker (+ sock dir), created by this test process (pid alive). */
function fakeRun(pid: number = process.pid) {
  const runDir = mkdtempSync("/tmp/f1run-");
  cleanup.push(runDir);
  const id = runDir.split("/").pop()!;
  mkdirSync(join(runDir, "sock"));
  writeFileSync(join(runDir, ".f1run-marker"), `${id} ${pid} 2026-12-03T00:00:00+00:00\n`);
  return runDir;
}

afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop()!, { recursive: true, force: true });
});

describe("pr140_run.sh: only on the isolated cluster of f1_isolated_run.sh (BL-9)", () => {
  it("(a) without the marker variable → exit 3, message, psql never called", () => {
    const sb = sandbox();
    const r = run({ PGHOST: sb.dir }, sb.bin);
    expect(r.status).toBe(3);
    expect(r.stdout).toContain("REFUSED");
    expect(r.stdout).toContain("f1_isolated_run.sh");
    expect(existsSync(sb.log)).toBe(false);
  });

  it("(b) foreign directory → exit 3, psql never called", () => {
    const sb = sandbox();
    const r = run({ PGHOST: sb.dir, F1_ISOLATED_RUN_DIR: sb.dir }, sb.bin);
    expect(r.status).toBe(3);
    expect(existsSync(sb.log)).toBe(false);
  });

  it("(b2) /tmp/f1run-* without marker, marker of a dead run, or wrong PGHOST → exit 3, psql never called", () => {
    const sb = sandbox();
    const noMarker = mkdtempSync("/tmp/f1run-");
    cleanup.push(noMarker);
    mkdirSync(join(noMarker, "sock"));
    expect(
      run({ PGHOST: join(noMarker, "sock"), F1_ISOLATED_RUN_DIR: noMarker }, sb.bin).status,
    ).toBe(3);

    const dead = fakeRun(2 ** 22 - 1); // pid that does not exist
    expect(run({ PGHOST: join(dead, "sock"), F1_ISOLATED_RUN_DIR: dead }, sb.bin).status).toBe(3);

    const live = fakeRun();
    expect(run({ PGHOST: sb.dir, F1_ISOLATED_RUN_DIR: live }, sb.bin).status).toBe(3);
    expect(existsSync(sb.log)).toBe(false);
  });

  it("server data_directory outside the run dir → exit 3 after one read-only SELECT, no database created", () => {
    const live = fakeRun();
    const sb = sandbox("/var/lib/postgresql/16/main");
    const r = run({ PGHOST: join(live, "sock"), F1_ISOLATED_RUN_DIR: live }, sb.bin);
    expect(r.status).toBe(3);
    expect(r.stdout).toContain("data_directory");
    const calls = readFileSync(sb.log, "utf8").trim().split("\n");
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("current_setting('data_directory')");
    expect(calls.join("\n")).not.toMatch(/create database|drop role/i);
  });

  it("f1_isolated_run.sh passes the marker variable before calling pr140_run.sh", () => {
    const src = readFileSync("scripts/db-tests/f1_isolated_run.sh", "utf8");
    const exportAt = src.indexOf('export F1_ISOLATED_RUN_DIR="$RUN_DIR"');
    expect(exportAt).toBeGreaterThan(0);
    expect(exportAt).toBeLessThan(src.indexOf("scripts/db-tests/pr140_run.sh"));
  });
});
