/** The devices whose speed, wait and memory the leaderboard can show. */
import type { Summary } from "./types";
import { tr } from "../lib/i18n";

/** In the order of the list. */
export const DEVICE_PLATFORMS = { mac: "Mac", windows: "Windows", linux: "Linux", ios: "iPhone", android: "Android" } as const;
export type DevicePlatform = keyof typeof DEVICE_PLATFORMS;

export interface Device {
  id: string;
  platform: DevicePlatform;
  name: string;
  chip: string;
  /** Memory or system version. */
  detail: string;
  /** Submissions behind a community device; missing for the ones we measured. */
  submissions?: number;
}

/** The reference Mac, whose results are the main table. */
export const MAC: Device = { id: "mac", platform: "mac", name: "Mac mini", chip: "Apple M5 Pro", detail: "48 GB" };

/** Only devices with results, so a platform without any does not show. */
export function devicesOf(summary: Summary): Device[] {
  return [
    MAC,
    ...Object.entries(summary.phones ?? {}).map(([id, phone]): Device => ({
      id, platform: phone.platform, name: phone.name, chip: phone.soc, detail: phone.system, submissions: phone.submissions,
    })),
  ];
}

export function deviceDetail(device: Device): string {
  return [device.chip, device.detail].filter(Boolean).join(" · ");
}

/** The devices that match every word of the search, by platform. */
export function groupDevices(devices: Device[], query: string): Array<{ platform: DevicePlatform; name: string; devices: Device[] }> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (Object.keys(DEVICE_PLATFORMS) as DevicePlatform[])
    .map((platform) => ({
      platform,
      name: DEVICE_PLATFORMS[platform],
      devices: devices.filter((device) => {
        const text = `${DEVICE_PLATFORMS[platform]} ${device.name} ${deviceDetail(device)} ${device.submissions != null ? `community ${tr("Community")}` : ""}`.toLowerCase();
        return device.platform === platform && words.every((word) => text.includes(word));
      }),
    }))
    .filter((group) => group.devices.length > 0);
}
