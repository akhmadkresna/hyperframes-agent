#!/usr/bin/env node
/**
 * Resolve digression needs. Demo-reconstruct uses catalog mockups (auto-ready);
 * --skip demotes a digression beat to explainer-stage.
 *
 * Usage:
 *   node scripts/apply-needs.mjs --out projects/x --list
 *   node scripts/apply-needs.mjs --out projects/x --beat b02 --skip
 *
 * Deprecated (no-op warn): --url / --capture — Layout C no longer uses live screenshots.
 */
import { access, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const out = { capture: false, skip: false, list: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--out") out.out = argv[++i];
    else if (a === "--beat") out.beat = argv[++i];
    else if (a === "--url") out.url = argv[++i];
    else if (a === "--skip") out.skip = true;
    else if (a === "--capture") out.capture = true;
    else if (a === "--list") out.list = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function rebuildNeeds(beats) {
  const items = [];
  for (const beat of beats) {
    if (beat.needs?.status === "blocked") {
      items.push({
        beatId: beat.id,
        t0: beat.t0,
        t1: beat.t1,
        mode: beat.mode,
        reason: beat.reason,
        ...beat.needs,
      });
    }
  }
  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    blockedCount: items.length,
    items,
    note:
      items.length === 0
        ? "No extra inputs blocked. You can proceed to /screen-talk build."
        : "Resolve blocked items (or say skip) before building those beats.",
  };
}

function agentReply(projectDir, screenTalk, needs) {
  const rel = path.relative(ROOT, projectDir).replaceAll("\\", "/");
  const modeSummary = screenTalk.beats
    .map((b) => `${b.id} ${b.mode} (${b.t0}-${b.t1}s)`)
    .join("\n- ");
  const lines = [
    "### Needs updated",
    "",
    `Project: \`${rel}\``,
    `Duration: ${screenTalk.durationSec}s | Beats: ${screenTalk.beats.length}`,
    "",
    "**Beat plan:**",
    `- ${modeSummary || "(none)"}`,
    "",
  ];
  if (!needs.items.length) {
    lines.push(
      "**Inputs needed:** none - you can say **build** / `/screen-talk`.",
    );
  } else {
    lines.push("**Inputs needed from you before build:**");
    lines.push("");
    for (const it of needs.items) {
      lines.push(
        `- **${it.beatId}** (${it.t0}s-${it.t1}s) - ${it.hint || it.reason}`,
      );
      lines.push(`  - Say **skip** to fall back to explainer-stage.`);
    }
  }
  return lines.join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.out) {
    console.log(`Usage:
  node scripts/apply-needs.mjs --out <project> --list
  node scripts/apply-needs.mjs --out <project> --beat b02 --skip

Demo-reconstruct beats use catalog mockups (design/mockups/demo/<id>.html) and are auto-ready.
--url / --capture are deprecated (no screenshot capture on Layout C).`);
    process.exit(args.help ? 0 : 1);
  }

  const projectDir = path.resolve(args.out);
  const stPath = path.join(projectDir, "SCREEN_TALK.json");
  await access(stPath);
  const screenTalk = JSON.parse(await readFile(stPath, "utf8"));

  if (args.list) {
    const needs = rebuildNeeds(screenTalk.beats);
    console.log(JSON.stringify(needs, null, 2));
    process.exit(0);
  }

  if (!args.beat) {
    console.error("Provide --beat b0N (or --list)");
    process.exit(1);
  }

  const beat = screenTalk.beats.find((b) => b.id === args.beat);
  if (!beat) {
    console.error(`Beat not found: ${args.beat}`);
    process.exit(1);
  }

  if (args.url || args.capture) {
    console.warn(
      "WARN: --url / --capture are deprecated. demo-reconstruct uses stylized mockup DOM from catalog id; no live screenshot capture.",
    );
  }

  if (args.skip) {
    beat.mode = "explainer-stage";
    beat.layout = "explainer-stage";
    beat.primary = "graphics";
    beat.reason = `${beat.reason || "digression"}|skipped_demo`;
    beat.needs = {
      status: "skipped",
      kind: "demo-mockup",
      catalogId: beat.digression?.id || beat.needs?.catalogId || null,
    };
    delete beat.capture;
    beat.cam = { orientation: "portrait", placement: "right-vignette" };
    beat.hf = {
      rules: [],
      blueprint: null,
      borrow: "faceless-explainer",
    };
    console.log(`Skipped demo mockup for ${beat.id} -> explainer-stage`);
  } else if (args.url) {
    // Mark ready with mockup; ignore URL for build (kept as optional note)
    beat.mode = "demo-reconstruct";
    beat.layout = "demo-reconstruct";
    beat.primary = "graphics";
    beat.needs = {
      status: "ready",
      kind: "demo-mockup",
      hint: beat.needs?.hint || beat.digression?.hint || "demo",
      suggestedUrl: beat.needs?.suggestedUrl || null,
      userUrl: args.url,
      catalogId: beat.digression?.id || beat.needs?.catalogId || null,
    };
    console.log(
      `Mockup ready for ${beat.id} (catalog: ${beat.needs.catalogId || "fallback"}). URL noted but not captured.`,
    );
  } else {
    console.error("Provide --skip (or deprecated --url to note a reference)");
    process.exit(1);
  }

  const needs = rebuildNeeds(screenTalk.beats);
  await writeFile(stPath, JSON.stringify(screenTalk, null, 2), "utf8");
  await writeFile(
    path.join(projectDir, "NEEDS.json"),
    JSON.stringify(needs, null, 2),
    "utf8",
  );

  const needsMd =
    needs.blockedCount === 0
      ? `# NEEDS - inputs before build\n\n**None blocked.** Ready for /screen-talk.\n`
      : `# NEEDS - inputs before build\n\nStill blocked: ${needs.items.map((i) => i.beatId).join(", ")}\n`;
  await writeFile(path.join(projectDir, "NEEDS.md"), needsMd, "utf8");

  const reply = agentReply(projectDir, screenTalk, needs);
  await writeFile(path.join(projectDir, "AGENT_REPLY.md"), reply, "utf8");
  await writeFile(
    path.join(projectDir, "PROJECT_STATUS.json"),
    JSON.stringify(
      {
        name: path.basename(projectDir),
        workflow: "screen-talk",
        stage: needs.blockedCount ? "needs-input" : "analyzed",
        beats: screenTalk.beats.length,
        blockedNeeds: needs.blockedCount,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );

  console.log("\n---------- AGENT_REPLY (paste into chat) ----------\n");
  console.log(reply);
  console.log("\n----------------------------------------------------");
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
