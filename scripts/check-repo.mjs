import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const MAX_REPO_BYTES = 10 * 1000 * 1000; // Strictly < 10 MB
const FORBIDDEN_DB_EXTENSIONS = [".db", ".sqlite", ".sqlite3", ".db-wal", ".db-shm"];

function runGit(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

function fail(message) {
  console.error(`[check:repo] FAIL: ${message}`);
  process.exit(1);
}

function isForbiddenEnvFile(filePath) {
  const base = path.basename(filePath);
  if (base === ".env.example") return false;
  return base === ".env" || base.startsWith(".env.");
}

function isForbiddenDbFile(filePath) {
  const lower = filePath.toLowerCase();
  return FORBIDDEN_DB_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function main() {
  // 1. Verify git repository exists and has strictly 1 branch: main
  //    (On GitHub Actions pull_request checkouts, HEAD is detached at refs/pull/<n>/merge.)
  const isCiPullRequest =
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.GITHUB_EVENT_NAME === "pull_request";

  let headBranch = "";
  let isDetachedHead = false;
  try {
    headBranch = runGit(["symbolic-ref", "--short", "HEAD"]).trim();
  } catch {
    if (isCiPullRequest && process.env.GITHUB_BASE_REF === "main") {
      isDetachedHead = true;
    } else {
      fail("Could not determine current git HEAD branch.");
    }
  }

  const branchesRaw = runGit(["for-each-ref", "--format=%(refname:short)", "refs/heads"]);
  const branches = branchesRaw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (isDetachedHead) {
    if (branches.some((b) => b !== "main")) {
      fail(
        `Expected only 'main' local branch in CI PR checkout, found branches=${JSON.stringify(branches)}.`
      );
    }
  } else if (branches.length !== 1 || branches[0] !== "main" || headBranch !== "main") {
    fail(
      `Expected strictly 1 branch 'main' (HEAD='main'), found branches=${JSON.stringify(branches)}, HEAD='${headBranch}'.`,
    );
  }

  // 2. Verify no .env or .db files are tracked in git index
  const trackedRaw = runGit(["ls-files", "-z", "--cached"]);
  const trackedFiles = trackedRaw.split("\0").filter(Boolean);

  const forbiddenTracked = trackedFiles.filter(
    (file) => isForbiddenEnvFile(file) || isForbiddenDbFile(file),
  );
  if (forbiddenTracked.length > 0) {
    fail(`Forbidden sensitive/database files tracked in git: ${forbiddenTracked.join(", ")}`);
  }

  // 3. Measure tracked + non-ignored working tree size (< 10 MB)
  const activeRaw = runGit(["ls-files", "-z", "--cached", "--others", "--exclude-standard"]);
  const activeFiles = Array.from(new Set(activeRaw.split("\0").filter(Boolean)));

  let totalBytes = 0;
  for (const relPath of activeFiles) {
    if (isForbiddenEnvFile(relPath) || isForbiddenDbFile(relPath)) {
      fail(`Non-ignored forbidden file present in working tree: ${relPath}`);
    }
    if (fs.existsSync(relPath)) {
      const stat = fs.statSync(relPath);
      if (stat.isFile()) {
        totalBytes += stat.size;
      }
    }
  }

  if (totalBytes >= MAX_REPO_BYTES) {
    fail(
      `Tracked/non-ignored repo size ${totalBytes} bytes (${(totalBytes / 1_000_000).toFixed(2)} MB) meets or exceeds 10 MB limit.`,
    );
  }

  const sizeMb = (totalBytes / 1_000_000).toFixed(3);
  console.log(
    `[check:repo] OK — branch=main (strictly 1), tracked=${trackedFiles.length} files, non-ignored size=${totalBytes} bytes (${sizeMb} MB < 10 MB), no .env/.db tracked.`,
  );
}

main();
