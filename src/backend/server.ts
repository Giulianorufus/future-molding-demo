import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import dotenv from "dotenv";
dotenv.config();

import pressRoutes from "./routes/pressRoutes";
import userRoutes from "./routes/userRoutes";
import aiRoutes from "./routes/aiRoutes";
import paramsRoutes from "./routes/paramsRoutes";
import calcRoutes from "./routes/calcRoutes";
import { createKnowledgeRoutes } from "./routes/knowledgeRoutes";
import { authMiddleware } from "./auth";
import { createKnowledgeRepository } from "./services/knowledgeRepositoryFactory";
import { createKnowledgeService } from "./services/knowledgeService";
import { getTelemetry, averageParseMs } from "../lib/cadTelemetry";

export const app = express();

// Global body size limit (keeps large payloads out by default)
app.use(express.json({ limit: "100kb" }));

// Security headers
app.use(helmet());

// Do not write CAD, recipe data or credentials to request logs.
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// CORS: allow list from env or default to localhost dev
const allowedOrigins = (process.env.CORS_ORIGINS || "http://localhost:5173").split(",").map((s) => s.trim());
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true,
  })
);

// Global Rate limit
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.RATE_LIMIT_MAX || "150"),
});
app.use(limiter);

// Basic security headers
app.use((req, res, next) => {
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  next();
});

// Per-route stricter limits (AI endpoint should be rate-limited separately)
const aiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.AI_RATE_LIMIT_MAX || "20") });

// Global guard: protect /api/* by default, whitelist login/register
app.use((req, res, next) => {
  try {
    if (!req.path.startsWith('/api')) return next();
    const publicPaths = ['/api/user/login', '/api/user/register'];
    if (publicPaths.includes(req.path)) return next();
    return authMiddleware(req, res, next);
  } catch (error) {
    return next(error);
  }
});

// Do not report a healthy server if application routes failed to load.
if (process.env.DISABLE_BACKEND_ROUTES !== "1") {
  app.use("/api/press", pressRoutes);
  app.use("/api/user", userRoutes);
  app.use("/api/ai", aiLimiter, aiRoutes);
  app.use("/api/params", paramsRoutes);
  app.use("/api/calc", calcRoutes);
  let knowledgeRouter: ReturnType<typeof createKnowledgeRoutes> | undefined;
  app.use("/api/knowledge", (req, res, next) => {
    try {
      knowledgeRouter ??= createKnowledgeRoutes(createKnowledgeService(createKnowledgeRepository()));
      return knowledgeRouter(req, res, next);
    } catch (error) {
      return next(error);
    }
  });
  app.get("/healthz", (_req, res) => res.json({ ok: true }));
}

// Dev-only telemetry endpoint for debug in non-production or when explicitly enabled
const devEnabled = process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_ENDPOINTS === "1";
if (devEnabled) {
  app.get("/dev/cad-telemetry", (_req, res) => {
    try {
      res.json({
        ...getTelemetry(),
        averageParseMs: averageParseMs(),
        ts: Date.now(),
      });
    } catch (e) {
      res.status(500).json({ error: 'failed to read telemetry' });
    }
  });
}
