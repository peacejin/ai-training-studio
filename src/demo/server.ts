import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";

export interface DemoServerHandle {
  url: string;
  close: () => Promise<void>;
}

export async function startDemoServer(
  port = 4173,
  host = "127.0.0.1"
): Promise<DemoServerHandle> {
  const server = createServer(async (request, response) => {
    const pathname = request.url?.split("?")[0] ?? "/";
    const fileName = pathname === "/" ? "demo-crm.html" : pathname.slice(1);
    const filePath = path.join(process.cwd(), "demo", fileName);

    try {
      const fileStat = await stat(filePath);
      if (!fileStat.isFile()) {
        response.writeHead(404);
        response.end("Not found");
        return;
      }

      response.writeHead(200, {
        "Content-Type": contentType(filePath)
      });
      createReadStream(filePath).pipe(response);
    } catch {
      response.writeHead(404);
      response.end("Not found");
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;

  return {
    url: `http://${host}:${actualPort}`,
    close: () => closeServer(server)
  };
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function contentType(filePath: string): string {
  if (filePath.endsWith(".html")) {
    return "text/html; charset=utf-8";
  }

  if (filePath.endsWith(".css")) {
    return "text/css; charset=utf-8";
  }

  if (filePath.endsWith(".js")) {
    return "application/javascript; charset=utf-8";
  }

  return "application/octet-stream";
}

if (require.main === module) {
  const portArgIndex = process.argv.indexOf("--port");
  const port =
    portArgIndex >= 0 && process.argv[portArgIndex + 1]
      ? Number(process.argv[portArgIndex + 1])
      : 4173;

  startDemoServer(port)
    .then((handle) => {
      console.log(`Demo CRM: ${handle.url}/demo-crm.html`);
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[demo-server] ${message}`);
      process.exitCode = 1;
    });
}
