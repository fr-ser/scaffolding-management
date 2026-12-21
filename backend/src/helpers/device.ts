import Bowser from "bowser";

import { ClientDevice } from "@/global/types/backendTypes";

/** What the user agent tells about the device; null where it tells nothing. */
export interface UserAgentDevice {
  /** e.g. `mobile`, `tablet` or `desktop` */
  deviceType: string | null;
  /** Name and version, e.g. `iOS 26.0` */
  os: string | null;
  /** Name and version, e.g. `Safari 26.0` */
  browser: string | null;
}

/** Name and version, leaving out what the user agent did not reveal. */
function nameAndVersion(name: string | undefined, version: string | undefined): string | null {
  return [name, version].filter(Boolean).join(" ") || null;
}

/**
 * The device type, OS and browser from the user agent.
 * Phones now send a user agent with a frozen OS version and without the model.
 * The touch points tell an iPad from a Mac.
 */
export function parseUserAgent(
  userAgent: string | undefined,
  touchPoints: number,
): UserAgentDevice {
  // Bowser rejects an empty user agent
  if (!userAgent) return { deviceType: null, os: null, browser: null };
  const parsed = Bowser.parse(userAgent);
  const browser = nameAndVersion(parsed.browser.name, parsed.browser.version);
  // iPads ask for the desktop version of websites and claim to be a Mac, but Macs have no touch screen
  if (parsed.os.name === "macOS" && touchPoints > 1) {
    return { deviceType: "tablet", os: "iPadOS", browser };
  }
  return {
    deviceType: parsed.platform.type ?? null,
    os: nameAndVersion(parsed.os.name, parsed.os.version),
    browser,
  };
}

/**
 * A summary of the device for the log, e.g.
 * `mobile, iOS 26.0, Safari 26.0, screen 375x667, window 375x548, pixel ratio 2, touch points 5, user agent "..."`.
 * The full user agent is logged too, for the details that some browsers still send (e.g. the Android model).
 * Sizes are in CSS pixels: the pixel ratio tells the physical resolution.
 */
export function describeDevice(userAgent: string | undefined, device: ClientDevice): string {
  const { deviceType, os, browser } = parseUserAgent(userAgent, device.touchPoints);
  return [
    deviceType ?? "unknown",
    os ?? "unknown",
    browser ?? "unknown",
    `screen ${device.screenWidth}x${device.screenHeight}`,
    `window ${device.windowWidth}x${device.windowHeight}`,
    `pixel ratio ${Number(device.pixelRatio.toFixed(2))}`,
    `touch points ${device.touchPoints}`,
    `user agent ${JSON.stringify(userAgent ?? "")}`,
  ].join(", ");
}
