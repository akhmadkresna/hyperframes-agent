#!/usr/bin/env node
/**
 * Create a new project with a footage drop folder.
 *
 * Usage:
 *   npm run new -- my-talk
 *   npm run new -- "Email verification tip"
 *   node scripts/new-project.mjs my-talk
 *   node scripts/new-project.mjs my-aroll --workflow a-roll
 *
 * Agent trigger phrases: "new project", "scaffold project", "new a-roll project"
 */
import { mkdir, writeFile, access, cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PROJECTS = path.join(ROOT, "projects");

function slugify(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || `talk-${Date.now()}`;
}

function parseArgs(argv) {
  const out = { initHyperframes: false, workflow: "screen-talk" };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--name" || a === "-n") out.name = argv[++i];
    else if (a === "--out") out.out = argv[++i];
    else if (a === "--workflow" || a === "-w") out.workflow = argv[++i];
    else if (a === "--init-hyperframes") out.initHyperframes = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (!a.startsWith("-")) positional.push(a);
  }
  if (!out.name && positional.length) out.name = positional.join(" ");
  const w = String(out.workflow || "screen-talk").toLowerCase();
  if (w === "a-roll" || w === "aroll" || w === "camera-play" || w === "camera_play") {
    out.workflow = "camera-play";
  } else {
    out.workflow = "screen-talk";
  }
  return out;
}

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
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

async function scaffoldCameraPlay(projectDir, slug) {
  await mkdir(path.join(projectDir, "assets"), { recursive: true });
  await mkdir(path.join(projectDir, "compositions"), { recursive: true });
  await mkdir(path.join(projectDir, "renders"), { recursive: true });
  await mkdir(path.join(projectDir, "design", "camera-play"), { recursive: true });
  await mkdir(path.join(projectDir, "config"), { recursive: true });

  const frameSrc = path.join(ROOT, "design", "camera-play", "frame.md");
  await cp(frameSrc, path.join(projectDir, "design", "camera-play", "frame.md"));
  await cp(frameSrc, path.join(projectDir, "frame.md"));

  const briefSrc = path.join(ROOT, "templates", "project", "BRIEF-aroll.md");
  await cp(briefSrc, path.join(projectDir, "BRIEF.md"));

  await writeFile(
    path.join(projectDir, "hyperframes.json"),
    JSON.stringify(
      {
        name: slug,
        workflow: "camera-play",
        format: "1920x1080",
        skill: "a-roll",
      },
      null,
      2,
    ),
    "utf8",
  );

  const skillSrc = path.join(ROOT, "skills", "a-roll");
  const skillDest = path.join(projectDir, ".cursor", "skills", "a-roll");
  if (await exists(skillSrc)) {
    await mkdir(path.dirname(skillDest), { recursive: true });
    await cp(skillSrc, skillDest, { recursive: true });
  }

  // Also keep a-roll skill at repo .cursor for agent discovery
  const cursorSkill = path.join(ROOT, ".cursor", "skills", "a-roll");
  if (await exists(skillSrc) && !(await exists(cursorSkill))) {
    await mkdir(path.dirname(cursorSkill), { recursive: true });
    await cp(skillSrc, cursorSkill, { recursive: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || (!args.name && !args.out)) {
    console.log(`Create a new project (footage drop folder included).

Usage:
  node scripts/new-project.mjs <project-name>
  node scripts/new-project.mjs <project-name> --workflow a-roll
  npm run new -- <project-name>
  npm run new -- <project-name> -- --workflow a-roll

Workflows:
  screen-talk (default)  → cam.mp4 + screen.mp4
  a-roll / camera-play   → aroll.mp4 (16:9 talking head)
`);
    process.exit(args.help ? 0 : 1);
  }

  const slug = args.out
    ? path.basename(path.resolve(args.out))
    : slugify(args.name);
  const projectDir = args.out
    ? path.resolve(args.out)
    : path.join(PROJECTS, slug);
  const isAroll = args.workflow === "camera-play";

  if (await exists(path.join(projectDir, "hyperframes.json"))) {
    console.error(`Project already exists: ${projectDir}`);
    console.error(`Open it and drop files in footage/, or pick another name.`);
    process.exit(2);
  }

  if (isAroll) {
    await scaffoldCameraPlay(projectDir, slug);
  } else {
    const scaffoldArgs = ["scripts/scaffold.mjs", "--out", projectDir];
    if (args.initHyperframes) scaffoldArgs.push("--init-hyperframes");
    await run(process.execPath, scaffoldArgs, { shell: false, cwd: ROOT });
  }

  const footageDir = path.join(projectDir, "footage");
  await mkdir(footageDir, { recursive: true });
  const relProject = path.relative(ROOT, projectDir).replaceAll("\\", "/");

  if (isAroll) {
    await writeFile(
      path.join(footageDir, "README.md"),
      `# Footage drop zone — camera-play A-roll

Place **one** 16:9 talking-head file:

| File | What |
| --- | --- |
| \`aroll.mp4\` | Landscape A-roll + microphone audio |

Alternates the analyzer also accepts: \`a-roll.mp4\`, \`talk.mp4\`, \`cam.mp4\`.

VO language defaults from \`config/framework.json\` (whisper \`--language id\`).

When ready:

\`\`\`powershell
node scripts/analyze-aroll.mjs --out ${relProject}
\`\`\`

Or tell the agent: **analyze this a-roll** / **run camera-play adapter**.
`,
      "utf8",
    );
    await writeFile(path.join(footageDir, ".gitkeep"), "", "utf8");

    await writeFile(
      path.join(projectDir, "NEXT.md"),
      `# Next steps — ${slug}

1. Drop A-roll into \`footage/aroll.mp4\` (16:9)
2. Run adapter:
   \`\`\`powershell
   node scripts/analyze-aroll.mjs --out ${relProject}
   \`\`\`
3. Skim/edit \`CAMERA_PLAY.json\` zoom map (optional taste pass)
4. In Cursor: prompt \`/a-roll\` (or "build this a-roll project")
5. Studio: \`npm run studio -- --out ${relProject}\` → http://localhost:3002
6. Release: \`npx hyperframes render --gpu --output renders/release.mp4\`
`,
      "utf8",
    );

    await writeFile(
      path.join(projectDir, "PROJECT_STATUS.json"),
      JSON.stringify(
        {
          name: slug,
          workflow: "camera-play",
          stage: "awaiting-footage",
          footageDir: "footage",
          expected: {
            aroll: [
              "footage/aroll.mp4",
              "footage/a-roll.mp4",
              "footage/talk.mp4",
              "footage/cam.mp4",
            ],
          },
          createdAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      "utf8",
    );
  } else {
    await writeFile(
      path.join(footageDir, "README.md"),
      `# Footage drop zone

Place **exactly these two files** (same duration, edited/synced):

| File | What |
| --- | --- |
| \`cam.mp4\` | Portrait webcam + microphone audio (**Bahasa Indonesia** VO) |
| \`screen.mp4\` | Screen recording (16:9), same length as cam |

Cam language is fixed at framework level (\`config/framework.json\` → whisper \`--language id\`).

Optional alternates the analyzer also accepts:

- \`webcam.mp4\` / \`camera.mp4\` → treated as cam
- \`screen-record.mp4\` / \`desktop.mp4\` → treated as screen

When ready:

\`\`\`powershell
npm run analyze -- --out ${relProject}
\`\`\`

Or tell the agent: **analyze this project** / **run adapter**.
`,
      "utf8",
    );
    await writeFile(path.join(footageDir, ".gitkeep"), "", "utf8");

    await writeFile(
      path.join(projectDir, "NEXT.md"),
      `# Next steps — ${slug}

1. Drop footages into \`footage/\`
   - \`footage/cam.mp4\` (portrait)
   - \`footage/screen.mp4\` (same length)
2. Run adapter:
   \`\`\`powershell
   npm run analyze -- --out ${relProject}
   \`\`\`
3. In Cursor: open this folder and prompt \`/screen-talk\` (or "build this screen-talk project").
4. Studio (one only): \`npm run studio -- --out ${relProject}\` → http://localhost:3002
5. Release: \`npx hyperframes render --gpu --output renders/release.mp4\`
`,
      "utf8",
    );

    await writeFile(
      path.join(projectDir, "PROJECT_STATUS.json"),
      JSON.stringify(
        {
          name: slug,
          workflow: "screen-talk",
          stage: "awaiting-footage",
          footageDir: "footage",
          expected: {
            cam: ["footage/cam.mp4", "footage/webcam.mp4", "footage/camera.mp4"],
            screen: [
              "footage/screen.mp4",
              "footage/screen-record.mp4",
              "footage/desktop.mp4",
            ],
          },
          createdAt: new Date().toISOString(),
        },
        null,
        2,
      ),
      "utf8",
    );
  }

  const rel = path.relative(ROOT, projectDir);
  console.log("");
  console.log(`New project ready → ${projectDir}`);
  console.log(`Workflow: ${args.workflow}`);
  console.log("");
  if (isAroll) {
    console.log("Place footage:");
    console.log(`  ${path.join(rel, "footage", "aroll.mp4")}`);
    console.log("");
    console.log("Then:");
    console.log(`  node scripts/analyze-aroll.mjs --out ${rel.replaceAll("\\", "/")}`);
  } else {
    console.log("Place footages:");
    console.log(`  ${path.join(rel, "footage", "cam.mp4")}`);
    console.log(`  ${path.join(rel, "footage", "screen.mp4")}`);
    console.log("");
    console.log("Then:");
    console.log(`  node scripts/analyze.mjs --out ${rel.replaceAll("\\", "/")}`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
