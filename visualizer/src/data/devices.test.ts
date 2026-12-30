import { describe, expect, it } from "vitest";
import { deviceDetail, devicesOf, groupDevices, MAC, type Device } from "./devices";
import type { PhoneInfo, Summary } from "./types";

const phone = (patch: Partial<PhoneInfo>): PhoneInfo => ({ name: "Phone", soc: "Chip", platform: "android", system: "Android 16", entries: {}, ...patch });
const summary = { phones: { own: phone({ name: "Own" }), theirs: phone({ name: "Theirs", platform: "ios", system: "iOS 27", submissions: 4 }) } } as unknown as Summary;
const devices = devicesOf(summary);
const found = (list: Device[], query: string) => groupDevices(list, query).flatMap((group) => group.devices.map((device) => device.id));

describe("the device list", () => {
  it("has the Mac and every phone with results, grouped in a fixed order", () => {
    expect(groupDevices(devices, "").map((group) => [group.name, group.devices.map((device) => device.id)])).toEqual([
      ["Mac", ["mac"]], ["iPhone", ["theirs"]], ["Android", ["own"]],
    ]);
    expect(devicesOf({} as Summary)).toEqual([MAC]);
  });

  it("finds devices by platform, name, chip and origin, all words together", () => {
    expect(found(devices, "iphone")).toEqual(["theirs"]);
    expect(found(devices, "m5 mini")).toEqual(["mac"]);
    expect(found(devices, "community")).toEqual(["theirs"]);
    expect(found(devices, "own ios")).toEqual([]);
  });

  it("knows the submissions behind a community device only", () => {
    expect(devices.map((device) => device.submissions)).toEqual([undefined, undefined, 4]);
    expect(deviceDetail(devices[1])).toBe("Chip · Android 16");
  });
});
