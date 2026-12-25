import express, { type Request, type Response } from "express";
import { page } from "./page";

const app = express();
const port = Number(process.env.PORT ?? 8080);
const backendUrl = process.env.BACKEND_URL ?? "http://localhost:8081";

// The load balancer calls this to decide whether the container is healthy
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

// Shows which version is live, so you can see deploys and rollbacks happen.
// Browsers get the front page; curl and fetch (Accept: */* or JSON) still get the JSON
app.get("/", (req: Request, res: Response) => {
  if (req.accepts(["json", "html"]) === "html") {
    res.type("html").send(page);
    return;
  }
  res.json({ version: process.env.APP_VERSION ?? "local" });
});

// Passes the name form on to the backend, so the browser only ever talks to this server
app.post("/api/people", express.json(), async (req: Request, res: Response) => {
  try {
    const backendRes = await fetch(`${backendUrl}/api/people`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req.body),
    });
    res.status(backendRes.status).type(backendRes.headers.get("content-type") ?? "application/json").send(await backendRes.text());
  } catch {
    res.status(502).json({ error: "Backend unavailable" });
  }
});

const server = app.listen(port, "0.0.0.0", () => {
  console.log(`Listening on port ${port}`);
});

// ECS sends SIGTERM before stopping a task: finish open requests, then exit
process.on("SIGTERM", () => {
  console.log("SIGTERM received, shutting down");
  server.close(() => process.exit(0));
});