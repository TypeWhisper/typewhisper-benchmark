/**
 * What a result says about the computer, and whether it is ready to measure. Reads hardware facts
 * only: no computer name, user name, serial number, address or path.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { join } from "node:path";

/** Highest share of the processors other programs may use. */
export const MAX_OTHER_CPU = 0.1;
export const MAX_ATTEMPTS = 3;

/** Repeats a pass while other programs used too much of the processor. Null when every attempt was disturbed. */
export async function undisturbed(pass, onDisturbed) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const result = await pass(attempt);
    if (result.otherCpu <= MAX_OTHER_CPU) return result;
    onDisturbed(result.otherCpu, attempt);
  }
  return null;
}

const read = (path) => {
  try {
    return readFileSync(path, "utf-8").replace(/\0/g, "").trim();
  } catch {
    return "";
  }
};
const run = (file, args) => {
  try {
    return execFileSync(file, args, { encoding: "utf-8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 }).trim();
  } catch (error) {
    return error.stdout?.trim() ?? "";
  }
};
const list = (path) => (existsSync(path) ? readdirSync(path) : []);

/** "13th Gen Intel(R) Core(TM) i7-1365U" -> "Intel Core i7-1365U", so every system names a chip the same way. */
export function chipName(raw) {
  return raw
    .replace(/\((R|TM|C)\)/gi, " ")
    .replace(/^\d+th Gen /i, "")
    .replace(/ @.*$/, "")
    .replace(/ (w\/|with) .*$/i, "")
    .replace(/ (\d+|\w+)-Core Processor.*$/i, "")
    .replace(/\b(CPU|Processor)\b/g, " ")
    .replace(/[^A-Za-z0-9 .+/_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** The size on the box: the system reports a little less, since hardware keeps some for itself. */
export function memoryGb(bytes) {
  const sizes = [1, 2, 3, 4, 6, 8, 12, 16, 18, 20, 24, 32, 36, 40, 48, 64, 80, 96, 128, 192, 256, 384, 512, 768, 1024];
  return sizes.find((size) => bytes / 2 ** 30 <= size * 1.01) ?? Math.round(bytes / 2 ** 30);
}

const WINDOWS_QUERY = `
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$cpu = @(Get-CimInstance Win32_Processor)
$os = Get-CimInstance Win32_OperatingSystem
$pc = Get-CimInstance Win32_ComputerSystem
$power = [System.Windows.Forms.SystemInformation]::PowerStatus
$schemes = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Power\\User\\PowerSchemes'
@{
  chip = $cpu[0].Name
  cores = ($cpu | Measure-Object NumberOfCores -Sum).Sum
  build = [int]$os.BuildNumber
  server = $os.ProductType -ne 1
  version = (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion').DisplayVersion
  model = "$($pc.Manufacturer) $($pc.Model)"
  line = "$($power.PowerLineStatus)"
  battery = @(Get-CimInstance Win32_Battery).Count -gt 0
  scheme = "$(powercfg /getactivescheme)"
  overlay = $schemes.ActiveOverlayAcPowerScheme
} | ConvertTo-Json -Compress`;

/** From the ids of Windows' own power schemes; the id of a scheme someone made is not kept. */
export function windowsPowerProfile(scheme, overlay) {
  if (/961cc777-2547-4f9d-8174-7d86181b8a7a/i.test(overlay ?? "")) return "saver";
  if (/ded574b5-45a0-4f42-8737-46345c09c238/i.test(overlay ?? "")) return "performance";
  if (/a1841308-3541-4fab-bc81-f71556f20b4a/i.test(scheme)) return "saver";
  if (/381b4222-f694-41f0-9685-ff5bb260df2e/i.test(scheme)) return "balanced";
  if (/8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c|e9a42b02-d5df-448d-aa00-03f14749eb61/i.test(scheme)) return "performance";
  return "other";
}

export const VIRTUAL = /virtual|vmware|kvm|qemu|\bxen\b|\bhvm\b|parallels|bochs|amazon ec2|google compute|openstack/i;

function windows() {
  const info = JSON.parse(run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", WINDOWS_QUERY]) || "{}");
  const name = info.server ? "Windows Server" : info.build >= 22000 ? "Windows 11" : "Windows 10";
  return {
    chip: info.chip,
    cores: info.cores,
    system: `${name} ${info.version ?? ""}`,
    laptop: Boolean(info.battery),
    // A desktop without a battery reports "Online" too; "Unknown" says nothing.
    power: info.line === "Offline" ? "battery" : info.line === "Online" || !info.battery ? "mains" : "unknown",
    powerProfile: windowsPowerProfile(info.scheme ?? "", info.overlay),
    virtual: VIRTUAL.test(info.model ?? ""),
  };
}

function linux() {
  const cpuDir = "/sys/devices/system/cpu";
  const cores = new Set(
    list(cpuDir).filter((name) => /^cpu\d+$/.test(name)).map((name) => {
      const topology = join(cpuDir, name, "topology");
      return read(join(topology, "thread_siblings_list")) || read(join(topology, "core_cpus_list")) || name;
    })
  );
  const release_ = Object.fromEntries(read("/etc/os-release").split("\n").map((line) => line.replace(/"/g, "").split("=")));
  const supplies = list("/sys/class/power_supply").map((name) => join("/sys/class/power_supply", name));
  // Mice and headsets have batteries too, marked with the scope "Device".
  const battery = supplies.some((dir) => read(join(dir, "type")) === "Battery" && read(join(dir, "scope")) !== "Device");
  const plugged = supplies.some((dir) => ["Mains", "USB"].includes(read(join(dir, "type"))) && read(join(dir, "online")) === "1");
  const profile = read("/sys/firmware/acpi/platform_profile");
  const virtualization = run("systemd-detect-virt", []);
  const intel = cpus()[0]?.model;
  return {
    chip: arch() === "x64" ? intel : read("/proc/device-tree/model") || run("lscpu", []).match(/^Model name:\s*(.+)$/m)?.[1] || intel,
    cores: cores.size || cpus().length,
    system: `${release_.NAME ?? "Linux"} ${release_.VERSION_ID ?? ""} (Linux ${release().split(".").slice(0, 2).join(".")})`,
    laptop: battery,
    power: !battery || plugged ? "mains" : "battery",
    powerProfile: { "low-power": "saver", quiet: "saver", balanced: "balanced", performance: "performance" }[profile] ?? "other",
    virtual: virtualization
      ? virtualization !== "none"
      : /^flags.*\bhypervisor\b/m.test(read("/proc/cpuinfo")) || /microsoft/i.test(read("/proc/version")) || existsSync("/.dockerenv"),
  };
}

function mac() {
  const battery = run("pmset", ["-g", "batt"]);
  const mode = run("pmset", ["-g"]).match(/\b(?:lowpowermode|powermode)\s+(\d)/)?.[1];
  return {
    chip: run("sysctl", ["-n", "machdep.cpu.brand_string"]),
    cores: Number(run("sysctl", ["-n", "hw.physicalcpu"])),
    system: `macOS ${run("sw_vers", ["-productVersion"])}`,
    laptop: /InternalBattery/.test(battery),
    power: /'AC Power'/.test(battery) ? "mains" : "battery",
    powerProfile: mode === "1" ? "saver" : mode === "2" ? "performance" : "balanced",
    virtual: run("sysctl", ["-n", "kern.hv_vmm_present"]) === "1",
  };
}

/** The computer (`device`) and how it is set up right now (`conditions`). */
export function readComputer() {
  const readers = { win32: ["windows", windows], linux: ["linux", linux], darwin: ["mac", mac] };
  if (!readers[platform()]) throw new Error("This works on Windows, Linux and macOS only.");
  const [name, reader] = readers[platform()];
  const { chip, cores, system, laptop, power, powerProfile, virtual } = reader();
  const threads = cpus().length;
  return {
    device: {
      platform: name,
      chip: chipName(chip || cpus()[0]?.model || "") || "unknown",
      arch: arch(),
      cores: cores || threads,
      threads,
      memoryGb: memoryGb(totalmem()),
      system: system.replace(/[^A-Za-z0-9 .()_/-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60),
      laptop,
    },
    conditions: { power, powerProfile, virtual },
  };
}

/** What makes a result unusable, in words for the person at the computer. */
export function conditionProblems({ power, powerProfile, virtual }) {
  return [
    power !== "mains" && "The computer runs on battery. Plug it in.",
    powerProfile === "saver" && "Power saving is on. Switch it off.",
    virtual && "This is a virtual machine, a container or WSL. Measure on the system itself.",
  ].filter(Boolean);
}

/** Share of all processors in use over the next seconds. */
export async function cpuInUse(seconds) {
  const sample = () => cpus().map(({ times }) => [times.idle, times.user + times.nice + times.sys + times.idle + times.irq]);
  const before = sample();
  await new Promise((done) => setTimeout(done, seconds * 1000));
  const after = sample();
  const delta = (index) => after.reduce((sum, times, cpu) => sum + times[index] - before[cpu][index], 0);
  return delta(1) > 0 ? 1 - delta(0) / delta(1) : 0;
}

let sensor;
/** The processor's temperature in °C. Only Linux tells it without administrator rights; null elsewhere. */
export function cpuTemperature() {
  if (platform() !== "linux") return null;
  sensor ??=
    list("/sys/class/hwmon").map((name) => join("/sys/class/hwmon", name))
      .filter((dir) => ["coretemp", "k10temp", "zenpower"].includes(read(join(dir, "name"))))
      .map((dir) => join(dir, "temp1_input"))[0] ??
    list("/sys/class/thermal").map((name) => join("/sys/class/thermal", name))
      .filter((dir) => /x86_pkg_temp|cpu/i.test(read(join(dir, "type"))))
      .map((dir) => join(dir, "temp"))[0] ??
    "";
  const value = Number(sensor && read(sensor));
  return value > 0 ? Math.round(value / 1000) : null;
}
