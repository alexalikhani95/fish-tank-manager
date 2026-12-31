import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

// Public seam: backup.sh, real MongoDB and disposable archives. No AWS or production access.
function run(command, args, options = {}) {
  return spawnSync(command, args, {
    encoding: "utf8",
    timeout: 120_000,
    ...options,
  });
}

function checked(command, args, options) {
  const result = run(command, args, options);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  return result.stdout.trim();
}

test("backup accepts empty Tanks and logs and rejects incomplete copies", async (t) => {
  const temp = mkdtempSync(join(tmpdir(), "fishtank-backup-test-"));
  let container;
  t.after(() => {
    if (container) run("docker", ["rm", "-f", "-v", container]);
    rmSync(temp, { recursive: true, force: true });
  });
  container = checked("docker", [
    "run",
    "-d",
    "--rm",
    "-v",
    `${temp}:/fixtures`,
    "mongo:8",
  ]);
  const mongo = (script) =>
    checked("docker", [
      "exec",
      container,
      "mongosh",
      "--quiet",
      "--eval",
      script,
    ]);
  for (let attempt = 0; ; attempt++) {
    const result = run("docker", [
      "exec",
      container,
      "mongosh",
      "--quiet",
      "--eval",
      "db.adminCommand({ ping: 1 })",
    ]);
    if (result.status === 0) break;
    assert.ok(attempt < 30, "disposable MongoDB starts");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  const address = checked("docker", [
    "inspect",
    "-f",
    "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}",
    container,
  ]);
  const source = `mongodb://${address}:27017/backup_fixture`;
  const docker = checked("sh", ["-c", "command -v docker"]);
  // Substitute a real, different archive at the restore boundary to exercise lost/extra
  // collections and lost documents. All dumps, restores and counts still use real tools.
  writeFileSync(
    join(temp, "docker"),
    `#!/bin/sh
if [ -n "$REPLACEMENT_ARCHIVE" ] && [ "$1" = exec ] && [ "$3" = mongorestore ]; then
  "$REAL_DOCKER" cp "$REPLACEMENT_ARCHIVE" "$2:/backup/archive.gz" || exit 1
fi
exec "$REAL_DOCKER" "$@"
`,
    { mode: 0o700 },
  );
  // No test can reach AWS, even if the script accidentally tries SSM or upload.
  const awsCalls = join(temp, "aws-calls");
  writeFileSync(
    join(temp, "aws"),
    '#!/bin/sh\necho called >> "$AWS_CALLS"\nexit 90\n',
    { mode: 0o700 },
  );
  const seed = (extra = "") =>
    mongo(
      `const d = db.getSiblingDB('backup_fixture'); d.dropDatabase(); d.users.insertOne({name:'fixture'}); d.tanks.insertOne({name:'fixture'}); ${extra}`,
    );
  const backup = (env = {}) =>
    run("bash", ["scripts/backup.sh"], {
      env: {
        ...process.env,
        PATH: `${temp}:${process.env.PATH}`,
        REAL_DOCKER: docker,
        AWS_CALLS: awsCalls,
        SOURCE_URI: source,
        BACKUP_BUCKET: "",
        ARCHIVE: "",
        OUT: "",
        GITHUB_ACTIONS: "",
        REPLACEMENT_ARCHIVE: "",
        ...env,
      },
    });
  const rejects = (env, message) => {
    const out = join(temp, "must-stay-unchanged.gz");
    writeFileSync(out, "existing archive");
    const result = backup({
      BACKUP_BUCKET: "must-never-upload",
      OUT: out,
      ...env,
    });
    assert.notEqual(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, message);
    assert.equal(readFileSync(out, "utf8"), "existing archive");
    assert.equal(existsSync(awsCalls), false, "no SSM or upload attempted");
  };
  const archive = (name, extra = "") => {
    seed(extra);
    checked("docker", [
      "exec",
      container,
      "mongodump",
      "--db=backup_fixture",
      `--archive=/fixtures/${name}.gz`,
      "--gzip",
    ]);
    return join(temp, `${name}.gz`);
  };

  await t.test("Users and Tanks with an absent WaterChange collection", () => {
    seed();
    const result = backup();
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /the copy restores whole/);
  });

  await t.test(
    "empty WaterChanges and empty WaterTests restore with zero counts",
    () => {
      seed(
        "d.createCollection('waterchanges'); d.createCollection('water_tests')",
      );
      const result = backup();
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stdout, /waterchanges\s+0/);
      assert.match(result.stdout, /water_tests\s+0/);
    },
  );

  await t.test(
    "nonempty logs restore and an archive-only recheck never uploads",
    () => {
      seed(
        "d.waterchanges.insertOne({percent:25}); d.water_tests.insertOne({readings:{ph:7}})",
      );
      const out = join(temp, "good.gz");
      const result = backup({ OUT: out });
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.ok(existsSync(out));
      const recheck = backup({
        ARCHIVE: out,
        SOURCE_URI: "",
        BACKUP_BUCKET: "must-never-upload",
      });
      assert.equal(recheck.status, 0, recheck.stdout + recheck.stderr);
      assert.equal(
        existsSync(awsCalls),
        false,
        "archive-only mode never reads SSM or uploads",
      );
    },
  );

  for (const operation of ["drop", "deleteMany"]) {
    const state = operation === "drop" ? "missing" : "empty";
    await t.test(`users ${state} rejects before saving`, () => {
      seed(`d.users.${operation}({})`);
      rejects({}, /required collection users is missing or empty/);
    });

    await t.test(`tanks ${state} restores whole`, () => {
      seed(`d.tanks.${operation}({})`);
      const result = backup();
      assert.equal(result.status, 0, result.stdout + result.stderr);
      assert.match(result.stdout, /the copy restores whole/);
      if (operation === "drop") assert.doesNotMatch(result.stdout, /tanks/);
      else assert.match(result.stdout, /tanks\s+0/);
    });
  }

  await t.test("empty dump rejects before saving", () => {
    mongo("db.getSiblingDB('backup_fixture').dropDatabase()");
    rejects({}, /mongodump reported no collections/);
  });

  await t.test("dump spanning databases rejects before saving", () => {
    seed();
    mongo(
      "db.getSiblingDB('another_fixture').users.insertOne({name:'fixture'})",
    );
    try {
      rejects(
        { SOURCE_URI: `mongodb://${address}:27017` },
        /the dump holds more than one database/,
      );
    } finally {
      mongo("db.getSiblingDB('another_fixture').dropDatabase()");
    }
  });

  await t.test(
    "WaterTest document-count mismatch rejects before saving",
    () => {
      const replacement = archive(
        "fewer-tests",
        "d.water_tests.insertOne({readings:{ph:7}})",
      );
      seed("d.water_tests.insertMany([{readings:{ph:7}},{readings:{ph:8}}])");
      rejects(
        { REPLACEMENT_ARCHIVE: replacement },
        /water_tests: dumped 2, restored 1/,
      );
    },
  );

  await t.test("missing dumped collection rejects before saving", () => {
    const replacement = archive("missing-tests");
    seed("d.water_tests.insertOne({readings:{ph:7}})");
    rejects(
      { REPLACEMENT_ARCHIVE: replacement },
      /water_tests: dumped 1, restored none/,
    );
  });

  for (const [state, extra, count] of [
    ["nonempty", "", 1],
    ["empty", "d.tanks.deleteMany({})", 0],
  ]) {
    await t.test(`dumped ${state} tanks not restored rejects`, () => {
      const replacement = archive(`no-tanks-${state}`, "d.tanks.drop()");
      seed(extra);
      rejects(
        { REPLACEMENT_ARCHIVE: replacement },
        new RegExp(`tanks: dumped ${count}, restored none`),
      );
    });
  }

  await t.test("extra restored collection rejects before saving", () => {
    const replacement = archive(
      "extra-tests",
      "d.water_tests.insertOne({readings:{ph:7}})",
    );
    seed();
    rejects(
      { REPLACEMENT_ARCHIVE: replacement },
      /the restored collections differ from the dumped ones/,
    );
  });

  await t.test("archive-only mode retains required collection checks", () => {
    const invalid = archive("missing-users", "d.users.drop()");
    rejects(
      { ARCHIVE: invalid, SOURCE_URI: "" },
      /required collection users is missing or empty in the restore/,
    );
  });

  await t.test("broken archive rejects before saving", () => {
    const broken = join(temp, "broken.gz");
    writeFileSync(broken, "not a MongoDB archive");
    rejects({ ARCHIVE: broken, SOURCE_URI: "" }, /mongorestore failed/);
  });

  assert.equal(existsSync(awsCalls), false, "no AWS call in the entire suite");
});
