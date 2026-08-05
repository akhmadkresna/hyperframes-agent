#!/usr/bin/env node
/**
 * Display-only text cleanup for on-screen copy (does not edit transcript.json).
 *
 * Core aliases = language / ASR generics (framework).
 * Project aliases = footage-specific whisper quirks in
 *   projects/<slug>/config/display-aliases.json
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

/** Generic ID / ASR cleanup — safe for every project. */
export const CORE_ALIASES = [
  [/\bresurs\b/gi, "research"],
  [/\bexekusi\b/gi, "eksekusi"],
  [/\bmenjeneri\b/gi, "generate"],
  [/\bAPI[-\s]?G\b/gi, "API key"],
  [/\bapi[-\s]?g\b/gi, "API key"],
  [/\bjetboard\b/gi, "chatbot"],
  [/\bmerlukan\b/gi, "memerlukan"],
  [/\bmemprom\b/gi, "prompt"],
  [/\bkastinisasi\b/gi, "kustomisasi"],
  [/\bjgbt\b/gi, "ChatGPT"],
  [/\bjudge\s*gpt\b/gi, "ChatGPT"],
];

/**
 * @param {Array<[RegExp|string, string]>} pairs
 * @returns {(s: unknown) => string}
 */
export function createDisplayText(pairs = CORE_ALIASES) {
  const compiled = pairs.map(([from, to]) => {
    if (from instanceof RegExp) return [from, to];
    // Plain string → whole-word, case-insensitive
    const esc = String(from).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return [new RegExp(`\\b${esc}\\b`, "gi"), to];
  });
  return function displayText(s) {
    let out = String(s ?? "");
    for (const [re, to] of compiled) out = out.replace(re, to);
    return out.replace(/\s+/g, " ").trim();
  };
}

/**
 * Load project override file:
 * { "aliases": { "UDU": "Odoo", "UDU19": "Odoo 19" } }
 * or { "aliases": [["UDU19", "Odoo 19"], ["boko material", "Tokomaterial"]] }
 */
export async function loadProjectAliases(projectDir) {
  const p = path.join(projectDir, "config", "display-aliases.json");
  try {
    const raw = JSON.parse(await readFile(p, "utf8"));
    const a = raw.aliases;
    if (!a) return [];
    if (Array.isArray(a)) {
      return a
        .filter((row) => Array.isArray(row) && row.length >= 2)
        .map(([from, to]) => [from, String(to)]);
    }
    if (typeof a === "object") {
      return Object.entries(a).map(([from, to]) => [from, String(to)]);
    }
  } catch {
    /* no project overrides */
  }
  return [];
}

export async function loadDisplayText(projectDir) {
  const project = await loadProjectAliases(projectDir);
  return createDisplayText([...CORE_ALIASES, ...project]);
}
