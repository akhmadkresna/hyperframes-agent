#!/usr/bin/env node
/**
 * Scaffold a screen-talk HyperFrames project directory and wire BRIEF + design.
 *
 * Usage:
 *   npm run scaffold -- --out projects/my-talk
 *   npm run scaffold -- --out projects/my-talk --init-hyperframes
 */
import { spawn } from "node:child_process";
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  writeFile,
  access,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = { initHyperframes: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--init-hyperframes") out.initHyperframes = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      shell: opts.shell ?? true,
      cwd: opts.cwd,
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited ${code}`));
    });
  });
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function copyDesign(projectDir) {
  await mkdir(path.join(projectDir, "design", "recipes"), { recursive: true });
  await mkdir(path.join(projectDir, "design", "references"), { recursive: true });
  if (!(await exists(path.join(projectDir, "DESIGN.md")))) {
    await copyFile(
      path.join(ROOT, "design", "DESIGN.md"),
      path.join(projectDir, "DESIGN.md"),
    );
  }
  if (!(await exists(path.join(projectDir, "frame.md")))) {
    await copyFile(
      path.join(ROOT, "design", "frame.md"),
      path.join(projectDir, "frame.md"),
    );
  }
  await cp(
    path.join(ROOT, "design", "recipes"),
    path.join(projectDir, "design", "recipes"),
    { recursive: true },
  );
  await cp(
    path.join(ROOT, "design", "references"),
    path.join(projectDir, "design", "references"),
    { recursive: true },
  );
  await mkdir(path.join(projectDir, "config"), { recursive: true });
  const aliasesDest = path.join(projectDir, "config", "display-aliases.json");
  if (!(await exists(aliasesDest))) {
    await copyFile(
      path.join(ROOT, "config", "display-aliases.example.json"),
      aliasesDest,
    );
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.out) {
    console.log(`Usage:
  npm run scaffold -- --out <projectDir>
  npm run scaffold -- --out <projectDir> --init-hyperframes`);
    process.exit(args.help ? 0 : 1);
  }

  const projectDir = path.resolve(args.out);
  await mkdir(path.join(projectDir, "assets"), { recursive: true });
  await mkdir(path.join(projectDir, "compositions"), { recursive: true });
  await mkdir(path.join(projectDir, "renders"), { recursive: true });

  if (args.initHyperframes) {
    console.log("Running hyperframes init…");
    const parent = path.dirname(projectDir);
    const name = path.basename(projectDir);
    await mkdir(parent, { recursive: true });
    if (!(await exists(path.join(projectDir, "index.html")))) {
      await run(
        "npx",
        [
          "hyperframes",
          "init",
          name,
          "--non-interactive",
          "--example",
          "blank",
        ],
        { cwd: parent },
      );
    }
  }

  await copyDesign(projectDir);

  const briefSrc = path.join(ROOT, "templates", "project", "BRIEF.md");
  const boardSrc = path.join(ROOT, "templates", "project", "STORYBOARD.md");
  if (!(await exists(path.join(projectDir, "BRIEF.md")))) {
    await copyFile(briefSrc, path.join(projectDir, "BRIEF.md"));
  } else {
    // Ensure workflow pin
    let brief = await readFile(path.join(projectDir, "BRIEF.md"), "utf8");
    if (!brief.includes("workflow: screen-talk")) {
      brief = brief.replace(
        /^---\n/,
        "---\nworkflow: screen-talk\nflow: companion\nstoryboard: yes\n",
      );
      await writeFile(path.join(projectDir, "BRIEF.md"), brief, "utf8");
    }
  }
  if (!(await exists(path.join(projectDir, "STORYBOARD.md")))) {
    await copyFile(boardSrc, path.join(projectDir, "STORYBOARD.md"));
  }

  await writeFile(
    path.join(projectDir, "hyperframes.json"),
    JSON.stringify(
      {
        name: path.basename(projectDir),
        workflow: "screen-talk",
        format: "1920x1080",
      },
      null,
      2,
    ),
    "utf8",
  );

  // Install skill into project .cursor/skills if present locally
  const skillSrc = path.join(ROOT, "skills", "screen-talk");
  const skillDest = path.join(projectDir, ".cursor", "skills", "screen-talk");
  if (await exists(skillSrc)) {
    await mkdir(path.dirname(skillDest), { recursive: true });
    await cp(skillSrc, skillDest, { recursive: true });
  }

  console.log(`Scaffolded → ${projectDir}`);
  console.log(`Footage drop: ${path.join(projectDir, "footage")}`);
  console.log(`Next: place cam.mp4 + screen.mp4 in footage/, then npm run analyze -- --out ${args.out}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
