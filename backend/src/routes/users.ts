import express from "express";
import basicAuth from "express-basic-auth";

import { getPermissionsForUser } from "@/authorization";
import { getAppDataSource } from "@/db";
import { LastPageLoad } from "@/db/entities/last_page_load";
import { describeDevice, parseUserAgent } from "@/helpers/device";
import { logInfo } from "@/helpers/logging";
import { LOGGED_OUT_COOKIE, getLoggedOutCookieOptions } from "@/helpers/middleware";
import { validateRequest } from "@/helpers/validateRequest";
import { ClientDevicePayload, clientDevicePayload } from "@/schemas/users";

export const usersRouter = express.Router();

usersRouter.get("", async (req: express.Request, res: express.Response) => {
  const { user } = (req as basicAuth.IBasicAuthedRequest).auth;
  res.json({ name: user, permissions: getPermissionsForUser(user) });
});

/** Starts the logout, which `logoutChallenge` completes on the next page load. */
usersRouter.post("/logout", (req: express.Request, res: express.Response) => {
  res.cookie(LOGGED_OUT_COOKIE, "1", getLoggedOutCookieOptions(req));
  res.status(204).end();
});

/**
 * Logs the device the user works on, which the frontend sends once per page load,
 * and keeps it as the latest page load of the user for the debug page.
 * Basic Auth has no sign-in request, so a page load is the closest to the start of a session.
 * It stores data, so the diagnostics login may not use it.
 */
usersRouter.post(
  "/device",
  validateRequest({ body: clientDevicePayload }),
  async (req: express.Request<object, unknown, ClientDevicePayload>, res: express.Response) => {
    const user = (req as unknown as basicAuth.IBasicAuthedRequest).auth.user;
    const userAgent = req.headers["user-agent"];
    const device = req.body;
    logInfo(`Device of ${user}: ${describeDevice(userAgent, device)}`);

    const { deviceType, os, browser } = parseUserAgent(userAgent, device.touchPoints);
    // the trigger sets updated_at when the row of the user exists
    await getAppDataSource()
      .getRepository(LastPageLoad)
      .upsert(
        {
          user_name: user,
          device_type: deviceType,
          os,
          browser,
          screen_width: device.screenWidth,
          screen_height: device.screenHeight,
          window_width: device.windowWidth,
          window_height: device.windowHeight,
          pixel_ratio: device.pixelRatio,
          touch_points: device.touchPoints,
          user_agent: userAgent || null,
        },
        ["user_name"],
      );
    res.status(204).end();
  },
);
