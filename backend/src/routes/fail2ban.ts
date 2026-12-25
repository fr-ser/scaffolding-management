import express from "express";

import { checkPermissionMiddleware } from "@/authorization";
import { Fail2banStatus, UserPermissions } from "@/global/types/backendTypes";
import { getFail2banStatus } from "@/helpers/fail2ban";

export const fail2banRouter = express.Router();

/**
 * The jails, their configuration and the current bans of fail2ban, which blocks IP addresses after failed logins (see deployment/README.md).
 * Like the logs, as the bans name the IP addresses of the failed logins.
 */
fail2banRouter.get(
  "/status",
  checkPermissionMiddleware(UserPermissions.LOGS_VIEW),
  async (_req: express.Request, res: express.Response<Fail2banStatus>) => {
    const status = await getFail2banStatus();
    res.setHeader("Cache-Control", "no-store");
    res.json(status);
  },
);
