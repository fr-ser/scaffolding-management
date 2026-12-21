import express from "express";
import basicAuth from "express-basic-auth";

import { getPermissionsForUser } from "@/authorization";
import { describeDevice } from "@/helpers/device";
import { logInfo } from "@/helpers/logging";
import { LOGGED_OUT_COOKIE, getLoggedOutCookieOptions } from "@/helpers/middleware";
import { validateRequest } from "@/helpers/validateRequest";
import { ClientDevicePayload, clientDevicePayload } from "@/schemas/users";

export const usersRouter = express.Router();

usersRouter.get("", async (req: express.Request, res: express.Response) => {
  res.json({
    permissions: getPermissionsForUser((req as basicAuth.IBasicAuthedRequest).auth.user),
  });
});

/** Starts the logout, which `logoutChallenge` completes on the next page load. */
usersRouter.post("/logout", (req: express.Request, res: express.Response) => {
  res.cookie(LOGGED_OUT_COOKIE, "1", getLoggedOutCookieOptions(req));
  res.status(204).end();
});

/**
 * Logs the device the user works on, which the frontend sends once per page load.
 * Basic Auth has no sign-in request, so a page load is the closest to the start of a session.
 */
// changes no data: listed in READ_ONLY_ALLOWED_ENDPOINTS for the read-only user
usersRouter.post(
  "/device",
  validateRequest({ body: clientDevicePayload }),
  (req: express.Request<object, unknown, ClientDevicePayload>, res: express.Response) => {
    const user = (req as unknown as basicAuth.IBasicAuthedRequest).auth.user;
    logInfo(`Device of ${user}: ${describeDevice(req.headers["user-agent"], req.body)}`);
    res.status(204).end();
  },
);
