import express from "express";
import basicAuth from "express-basic-auth";

import { getPermissionsForUser } from "@/authorization";
import { LOGGED_OUT_COOKIE, getLoggedOutCookieOptions } from "@/helpers/middleware";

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
