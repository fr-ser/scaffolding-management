import path from "node:path";

import compression from "compression";
import cors from "cors";
import "dotenv/config";
import express from "express";
import basicAuth from "express-basic-auth";
import "source-map-support/register";

import { USERS } from "@/authorization";
import { STATIC_FILE_ROOT } from "@/config";
import {
  apiErrorHandler,
  rejectBlankStrings,
  requestLogger,
  timeoutCheck,
} from "@/helpers/middleware";
import { articlesRouter } from "@/routes/articles";
import { clientsRouter } from "@/routes/clients";
import { documentsRouter } from "@/routes/documents";
import { ordersRouter } from "@/routes/orders";
import { usersRouter } from "@/routes/users";

export function getApp(options?: { requestLogging?: boolean }) {
  const app = express();

  app.use(cors());
  app.use(timeoutCheck);
  app.use(compression());

  if (options?.requestLogging) {
    app.use(requestLogger);
  }

  app.get("/api/health", (_, res) => {
    // this is a public endpoint (required for freshping)
    res.status(200).send("OK");
  });

  // this endpoint needs to be public for SSL renewal
  app.get("/.well-known/acme-challenge/:fileName", (req, res) => {
    const filePath = path.resolve(
      path.join(
        STATIC_FILE_ROOT,
        ".well-known",
        "acme-challenge",
        path.basename(req.params.fileName),
      ),
    );

    res.sendFile(filePath, { dotfiles: "allow" }, (err) => {
      if (err) {
        res.status(404).send("Not found");
      }
    });
  });

  app.use(
    basicAuth({
      challenge: true,
      realm: "scaffolding",
      users: Object.entries(USERS).reduce(
        (acc, [name, { password }]) => {
          acc[name] = password;
          return acc;
        },
        {} as Record<string, string>,
      ),
    }),
  );

  app.use(express.json({ limit: "5mb" }));
  app.use(express.text({ type: "text/plain", limit: "1mb" }));
  app.use(express.text({ type: "text/html", limit: "3mb" }));
  app.use(express.static(STATIC_FILE_ROOT));
  app.use("/api/users", usersRouter);
  app.use("/api/clients", rejectBlankStrings, clientsRouter);
  app.use("/api/orders", rejectBlankStrings, ordersRouter);
  app.use("/api/articles", rejectBlankStrings, articlesRouter);
  app.use("/api/documents", documentsRouter);
  app.use(apiErrorHandler);

  // this "catch all" route is required for frontend routing
  app.get("/{*splat}", (_, res) => {
    res.sendFile(path.resolve(path.join(STATIC_FILE_ROOT, "index.html")));
  });

  return app;
}
