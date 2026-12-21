import { describe, expect, test } from "vitest";

import { describeDevice, parseUserAgent } from "@/helpers/device";

const phone = {
  screenWidth: 412,
  screenHeight: 915,
  windowWidth: 412,
  windowHeight: 780,
  pixelRatio: 2.625,
  touchPoints: 5,
};
const desktop = {
  screenWidth: 1920,
  screenHeight: 1080,
  windowWidth: 1903,
  windowHeight: 959,
  pixelRatio: 1.100000023841858,
  touchPoints: 0,
};

describe("describeDevice", () => {
  test("describes an Android phone", () => {
    const userAgent =
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/143.0.0.0 Mobile Safari/537.36";
    expect(describeDevice(userAgent, phone)).toBe(
      "mobile, Android 10, Chrome 143.0.0.0, screen 412x915, window 412x780, pixel ratio 2.63, " +
        `touch points 5, user agent "${userAgent}"`,
    );
  });

  test("describes a desktop browser with rounded zoom", () => {
    const userAgent =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/143.0.0.0 Safari/537.36";
    expect(describeDevice(userAgent, desktop)).toMatch(
      /^desktop, Windows NT 10\.0, Chrome 143\.0\.0\.0, screen 1920x1080, window 1903x959, pixel ratio 1\.1, touch points 0, /,
    );
  });

  test("recognizes an iPad that claims to be a Mac by its touch screen", () => {
    const userAgent =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) " +
      "Version/26.0 Safari/605.1.15";
    expect(describeDevice(userAgent, { ...phone, touchPoints: 5 })).toMatch(
      /^tablet, iPadOS, Safari 26\.0, /,
    );
    expect(describeDevice(userAgent, desktop)).toMatch(/^desktop, macOS 10\.15\.7, Safari 26\.0, /);
  });

  test("describes a request without a user agent", () => {
    expect(describeDevice(undefined, desktop)).toMatch(
      /^unknown, unknown, unknown, screen 1920x1080, .*, user agent ""$/,
    );
  });
});

describe("parseUserAgent", () => {
  test("reads the device type, OS and browser", () => {
    const userAgent =
      "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) " +
      "Chrome/143.0.0.0 Mobile Safari/537.36";
    expect(parseUserAgent(userAgent, 5)).toEqual({
      deviceType: "mobile",
      os: "Android 10",
      browser: "Chrome 143.0.0.0",
    });
  });

  test("tells nothing without a user agent", () => {
    for (const userAgent of [undefined, ""]) {
      expect(parseUserAgent(userAgent, 0)).toEqual({ deviceType: null, os: null, browser: null });
    }
  });
});
