import express, { type Request, type Response } from "express";

const app = express();
const port = Number(process.env.PORT ?? 8080);

// The load balancer calls this to decide whether the container is healthy
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

// Shows which version is live, so you can see deploys and rollbacks happen
app.get("/", (_req: Request, res: Response) => {
  res.json({ version: process.env.APP_VERSION ?? "local" });
});

const server = app.listen(port, "0.0.0.0", () => {
  console.log(`Listening on port ${port}`);
});

// ECS sends SIGTERM before stopping a task: finish open requests, then exit
process.on("SIGTERM", () => {
  console.log("SIGTERM received, shutting down");
  server.close(() => process.exit(0));
});