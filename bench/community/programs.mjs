/**
 * Names the programs that keep the processor busy, so nobody has to guess what to close. The names
 * are only shown on the screen. They never go into the result file.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { cpus, platform } from "node:os";

const QUERIES = {
  win32: ["powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-Process | Where-Object { $_.Id -ne $PID -and $_.Id -ne 0 -and $null -ne $_.CPU } | ForEach-Object { "$($_.Id) $($_.CPU) $($_.Name)" }']],
  darwin: ["ps", ["-Ao", "pid=,time=,comm="]],
};

/** "1-02:03:04.5" or "2:03.45" in seconds. */
const seconds = (time) => time.split(/[-:]/).reverse().reduce((sum, part, i) => sum + Number(part) * [1, 60, 3600, 86400][i], 0);

/** Lines of "<id> <processor time> <name or path>" as {id: {name, seconds}}. */
export function parsePrograms(text) {
  const programs = {};
  for (const line of text.split("\n")) {
    const [, id, time, path] = line.match(/^\s*(\d+)\s+([\d:.-]+)\s+(.+?)\s*$/) ?? [];
    // The names go to a terminal, so nothing but plain characters.
    if (id) programs[id] = { name: path.split("/").at(-1).replace(/[^\p{L}\p{N} ._()+-]/gu, "").slice(0, 40), seconds: seconds(time) };
  }
  return programs;
}

/** /proc/<id>/stat: the name is in parentheses and can hold spaces and parentheses itself. */
export function parseLinuxStat(stat) {
  const end = stat.lastIndexOf(")");
  const fields = stat.slice(end + 2).split(" ");
  // User and system time, in ticks of 10 ms.
  return `${parseInt(stat)} ${(Number(fields[11]) + Number(fields[12])) / 100} ${stat.slice(stat.indexOf("(") + 1, end).replaceAll("/", " ")}`;
}

function readPrograms() {
  try {
    if (platform() === "linux") {
      const stats = readdirSync("/proc").filter((name) => /^\d+$/.test(name)).map((id) => {
        try {
          return parseLinuxStat(readFileSync(`/proc/${id}/stat`, "utf-8"));
        } catch {
          return ""; // It has ended in the meantime.
        }
      });
      return parsePrograms(stats.join("\n"));
    }
    const [file, args] = QUERIES[platform()];
    return parsePrograms(execFileSync(file, args, { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], timeout: 30_000, maxBuffer: 16 * 2 ** 20 }));
  } catch {
    return {}; // The names are a help, not a condition.
  }
}

/** The programs with the most processor time between two readings: [{name, share of the whole computer}]. */
export function busiest(before, after, elapsed, threads, own = process.pid) {
  const shares = {};
  for (const [id, { name, seconds }] of Object.entries(after)) {
    if (Number(id) === own) continue;
    const earlier = before[id]?.name === name ? before[id].seconds : 0;
    shares[name] = (shares[name] ?? 0) + (seconds - earlier) / elapsed / threads;
  }
  return Object.entries(shares)
    .map(([name, share]) => ({ name, share }))
    .filter(({ share }) => share >= 0.01)
    .sort((a, b) => b.share - a.share)
    .slice(0, 4);
}

/** Starts watching. The function it returns says who used the most since then, as text, or "" when nobody stands out. */
export function watchPrograms() {
  const before = readPrograms();
  const start = performance.now();
  return () => {
    if (!Object.keys(before).length) return "";
    const elapsed = (performance.now() - start) / 1000;
    return busiest(before, readPrograms(), elapsed, cpus().length).map(({ name, share }) => `${name} (${Math.round(share * 100)} %)`).join(", ");
  };
}
