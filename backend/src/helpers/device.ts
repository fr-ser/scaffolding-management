import Bowser from "bowser";

import { ClientDevice } from "@/global/types/backendTypes";

/** Name and version, leaving out what the user agent did not reveal. */
function nameAndVersion(name: string | undefined, version: string | undefined): string {
  return [name, version].filter(Boolean).join(" ") || "unknown";
}

/**
 * A summary of the device for the log, e.g.
 * `mobile, iOS 26.0, Safari 26.0, screen 375x667, window 375x548, pixel ratio 2, touch points 5, user agent "..."`.
 * The browser and OS come from the user agent, which phones now send with a frozen OS version and without the model,
 * so the full user agent is logged too, for the details that some browsers still send (e.g. the Android model).
 * Sizes are in CSS pixels: the pixel ratio tells the physical resolution.
 */
export function describeDevice(userAgent: string | undefined, device: ClientDevice): string {
  // Bowser rejects an empty user agent
  const parsed = userAgent ? Bowser.parse(userAgent) : undefined;
  let type = parsed?.platform.type ?? "unknown";
  let osName = nameAndVersion(parsed?.os.name, parsed?.os.version);
  // iPads ask for the desktop version of websites and claim to be a Mac, but Macs have no touch screen
  if (parsed?.os.name === "macOS" && device.touchPoints > 1) {
    type = "tablet";
    osName = "iPadOS";
  }

  return [
    type,
    osName,
    nameAndVersion(parsed?.browser.name, parsed?.browser.version),
    `screen ${device.screenWidth}x${device.screenHeight}`,
    `window ${device.windowWidth}x${device.windowHeight}`,
    `pixel ratio ${Number(device.pixelRatio.toFixed(2))}`,
    `touch points ${device.touchPoints}`,
    `user agent ${JSON.stringify(userAgent ?? "")}`,
  ].join(", ");
}
