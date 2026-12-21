import { z } from "zod";

import { Payload } from "@/schemas/common";

const pixels = z.number().int().min(0).max(100_000);

/** The `ClientDevice`, sent once per page load. */
export const clientDevicePayload = z.strictObject({
  screenWidth: pixels,
  screenHeight: pixels,
  windowWidth: pixels,
  windowHeight: pixels,
  pixelRatio: z.number().positive().max(100),
  touchPoints: z.number().int().min(0).max(1000),
});
export type ClientDevicePayload = Payload<typeof clientDevicePayload>;
