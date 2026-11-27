import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import helmet from "helmet";
import { allowedOrigins, env, isProd } from "./config/env";
import { loadUser } from "./middleware/auth";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { originCheck } from "./middleware/security";
import { api } from "./routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  // Behind Render's proxy: trust exactly the hops configured, so req.ip is the real client address.
  const tp = env.TRUST_PROXY;
  app.set("trust proxy", tp === "false" ? false : /^\d+$/.test(tp) ? Number(tp) : tp);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: { "img-src": ["'self'", "data:"], "style-src": ["'self'", "'unsafe-inline'"], "font-src": ["'self'", "data:"], "connect-src": ["'self'"], "frame-ancestors": ["'none'"] },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use("/api", cors({ origin: (o, cb) => cb(null, !o || allowedOrigins.includes(o)), credentials: true }));
  app.use(express.json({ limit: "200kb" }));
  app.use(cookieParser());
  app.use("/api", originCheck, loadUser, api);
  app.use("/api", notFoundHandler);

  // Production: serve the built React app from the same origin.
  const here = path.dirname(fileURLToPath(import.meta.url));
  const clientDist = [path.resolve(here, "../../client/dist"), path.resolve(here, "../client/dist"), path.resolve(process.cwd(), "client/dist")].find((p) => existsSync(path.join(p, "index.html")));
  if (clientDist) {
    app.use(express.static(clientDist, { index: false, maxAge: isProd ? "1h" : 0, setHeaders: (res, file) => file.includes("/assets/") && res.setHeader("Cache-Control", "public, max-age=31536000, immutable") }));
    app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
  }
  app.use(errorHandler);
  return app;
}
