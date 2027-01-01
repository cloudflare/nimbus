import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { promisify } from "node:util";

const exec = promisify(execFile);

// Locally a missing client skips its tests; in CI it fails them, so a sample
// is never left untested because its client wasn't installed.
const unavailable = (missing: boolean, reason: string) => (missing && !process.env.CI ? reason : false);

export const sampleClientUnavailable = {
  curl: unavailable(spawnSync("curl", ["--version"]).status !== 0, "curl is unavailable"),
  typescript: false as const,
  python: unavailable(spawnSync("python3", ["-c", "import requests"]).status !== 0, "python3 with requests is unavailable"),
};

export interface CapturedSampleRequest {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

export async function startSampleCapture() {
  const requests: CapturedSampleRequest[] = [];
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      requests.push({ method: request.method, url: request.url, headers: request.headers, body: Buffer.concat(chunks) });
      const body = '{"ok":true}';
      response.writeHead(200, {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(body),
        Connection: "close",
      });
      response.end(body);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  return {
    origin: `http://127.0.0.1:${address.port}`,
    async run(sample: { lang: string; source: string }, options: { cwd?: string; methods?: string[] } = {}): Promise<CapturedSampleRequest> {
      const before = requests.length;
      const command = sample.lang === "curl"
        ? ["bash", ["-c", sample.source]] as const
        : sample.lang === "python"
          ? ["python3", ["-c", sample.source]] as const
          : [process.execPath, ["--input-type=module", "--eval", sample.source]] as const;
      await exec(command[0], [...command[1]], { cwd: options.cwd, timeout: 10_000, maxBuffer: 1024 * 1024 });
      assert.equal(requests.length, before + 1, `exactly one HTTP request from ${sample.lang}`);
      const request = requests[before]!;
      assert.ok((options.methods ?? ["POST", "PUT"]).includes(request.method ?? ""), `${request.method} request`);
      return request;
    },
    async close() {
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    },
  };
}
