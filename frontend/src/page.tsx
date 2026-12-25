import type { CSSProperties } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const styles = {
  body: { margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", padding: "24px 16px", boxSizing: "border-box", background: "#f6f7f9", color: "#1a1d23", font: "16px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  main: { width: "100%", maxWidth: 560 },
  title: { margin: "0 0 4px", fontSize: 28, letterSpacing: "-0.02em" },
  subtitle: { margin: "0 0 28px", color: "#5f6672" },
  card: { background: "#ffffff", border: "1px solid #e2e5ea", borderRadius: 12, padding: 20, marginBottom: 16 },
  row: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { fontWeight: 600 },
  path: { fontWeight: 500, color: "#5f6672", marginLeft: 6 },
  button: { border: 0, borderRadius: 8, padding: "10px 18px", background: "#2f6fed", color: "#fff", font: "inherit", fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" },
  result: { marginTop: 14, display: "none" },
  meta: { fontSize: 13, color: "#5f6672", marginBottom: 6 },
  form: { display: "grid", gap: 12, marginTop: 14 },
  field: { display: "grid", gap: 4, fontSize: 14, fontWeight: 600 },
  input: { padding: "10px 12px", border: "1px solid #e2e5ea", borderRadius: 8, font: "inherit", fontWeight: 400 },
  output: { margin: 0, padding: 12, background: "#f0f2f5", border: "1px solid #e2e5ea", borderRadius: 8, overflowX: "auto", font: "14px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace" },
} satisfies Record<string, CSSProperties>;

function Endpoint({ name, path, action }: { name: string; path: string; action: string }) {
  return (
    <section className="card" style={styles.card}>
      <div style={styles.row}>
        <span style={styles.label}>
          {name}
          <code style={styles.path}>GET {path}</code>
        </span>
        <button data-path={path} style={styles.button}>{action}</button>
      </div>
      <div className="result" style={styles.result}>
        <div className="meta" style={styles.meta}></div>
        <pre style={styles.output}></pre>
      </div>
    </section>
  );
}

function NameForm() {
  return (
    <section className="card" style={styles.card}>
      <span style={styles.label}>
        Your name
        <code style={styles.path}>POST /api/people</code>
      </span>
      <form id="name-form" style={styles.form}>
        <label style={styles.field}>
          First name
          <input name="firstName" required autoComplete="given-name" style={styles.input} />
        </label>
        <label style={styles.field}>
          Last name
          <input name="lastName" required autoComplete="family-name" style={styles.input} />
        </label>
        <button type="submit" style={{ ...styles.button, justifySelf: "start" }}>Submit</button>
      </form>
      <div className="result" style={styles.result}>
        <div className="meta" style={styles.meta}></div>
        <pre style={styles.output}></pre>
      </div>
    </section>
  );
}

// Runs in the browser, not on the server: it's turned into a string and sent inside a <script> tag
function clientScript() {
  // Sends a request and shows the status, timing and response in the card the button belongs to
  async function send(button: HTMLButtonElement, path: string, init?: RequestInit) {
    const card = button.closest(".card")!;
    const result = card.querySelector<HTMLElement>(".result")!;
    const meta = card.querySelector<HTMLElement>(".meta")!;
    const out = card.querySelector("pre")!;
    button.disabled = true;
    button.style.opacity = "0.6";
    const started = performance.now();
    try {
      const res = await fetch(path, { ...init, headers: { Accept: "application/json", ...init?.headers } });
      const ms = Math.round(performance.now() - started);
      const body = await res.text();
      let text = body;
      try { text = JSON.stringify(JSON.parse(body), null, 2); } catch {}
      const color = res.ok ? "#1f9d55" : "#d64545";
      meta.innerHTML = `<span style="font-weight: 600; color: ${color};">${res.status} ${res.statusText}</span> · ${ms} ms`;
      out.textContent = text;
      return res.ok;
    } catch (err) {
      meta.innerHTML = '<span style="font-weight: 600; color: #d64545;">Request failed</span>';
      out.textContent = String(err);
      return false;
    } finally {
      result.style.display = "block";
      button.disabled = false;
      button.style.opacity = "";
    }
  }

  document.querySelectorAll<HTMLButtonElement>("button[data-path]").forEach((button) => {
    button.addEventListener("click", () => send(button, button.dataset.path!));
  });

  const form = document.querySelector<HTMLFormElement>("#name-form")!;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(form);
    const ok = await send(form.querySelector("button")!, "/api/people", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ firstName: data.get("firstName"), lastName: data.get("lastName") }),
    });
    if (ok) form.reset();
  });
}

function Page() {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>ECS Starter</title>
      </head>
      <body style={styles.body}>
        <main style={styles.main}>
          <h1 style={styles.title}>ECS Starter</h1>
          <p style={styles.subtitle}>Call the service's API endpoints and see the response.</p>
          <Endpoint name="Health" path="/health" action="Check health" />
          <Endpoint name="Version" path="/" action="Get version" />
          <NameForm />
        </main>
        <script dangerouslySetInnerHTML={{ __html: `(${clientScript.toString()})();` }} />
      </body>
    </html>
  );
}

// Front page served to browsers at "/", rendered once at startup
export const page = "<!doctype html>" + renderToStaticMarkup(<Page />);
