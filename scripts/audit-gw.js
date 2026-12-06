// Minimal local gateway for the disposable audit database: supabase-js talks to
// <url>/rest/v1/*, plain PostgREST has no such prefix (Kong adds it in the real
// stack). Strips /rest/v1 and forwards everything else untouched.
const http = require("node:http");
const TARGET_HOST = process.env.TARGET_HOST || "sociq_audit_rest";
const TARGET_PORT = Number(process.env.TARGET_PORT || 3000);
http
  .createServer((req, res) => {
    const path = req.url.replace(/^\/rest\/v1/, "") || "/";
    const up = http.request(
      { host: TARGET_HOST, port: TARGET_PORT, method: req.method, path, headers: req.headers },
      (r) => {
        res.writeHead(r.statusCode || 502, r.headers);
        r.pipe(res);
      },
    );
    up.on("error", (e) => {
      res.writeHead(502, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: `gateway: ${e.message}` }));
    });
    req.pipe(up);
  })
  .listen(8000, "0.0.0.0");
