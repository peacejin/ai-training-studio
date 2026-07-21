export function buildOpenApiDocument(
  options: {
    serverUrl?: string;
  } = {}
): Record<string, unknown> {
  return {
    openapi: "3.1.0",
    info: {
      title: "Training Video Agent API",
      version: "0.1.0",
      description:
        "Read-only artifact API plus a pipeline trigger for workflow automation runs."
    },
    servers: [
      {
        url: options.serverUrl ?? "http://127.0.0.1:5174/api"
      }
    ],
    paths: {
      "/health": {
        get: {
          summary: "Health check",
          responses: {
            "200": {
              description: "Server health and artifact root."
            }
          }
        }
      },
      "/config/validate": {
        get: {
          summary: "Validate local runtime configuration",
          parameters: [
            queryParameter("configPath", "Pipeline config path."),
            queryParameter("workflowPath", "Workflow JSON path."),
            queryParameter("sourcePath", "Transcript markdown path."),
            queryParameter("artifactsRoot", "Artifact root directory.")
          ],
          responses: {
            "200": {
              description: "Configuration validation report."
            }
          }
        }
      },
      "/projects": {
        get: {
          summary: "List artifact projects",
          responses: {
            "200": {
              description: "Project summaries."
            }
          }
        }
      },
      "/projects/{projectId}": {
        get: {
          summary: "Get a project summary",
          parameters: [pathParameter("projectId", "Artifact project id.")],
          responses: {
            "200": {
              description: "Project summary."
            },
            "404": {
              description: "Project not found."
            }
          }
        }
      },
      "/projects/{projectId}/runs": {
        get: {
          summary: "List runs for a project",
          parameters: [pathParameter("projectId", "Artifact project id.")],
          responses: {
            "200": {
              description: "Run summaries."
            }
          }
        }
      },
      "/projects/{projectId}/runs/{runId}": {
        get: {
          summary: "Get a run detail",
          parameters: [
            pathParameter("projectId", "Artifact project id."),
            pathParameter("runId", "Run id such as run-001.")
          ],
          responses: {
            "200": {
              description: "Run detail with parsed JSON artifacts."
            },
            "404": {
              description: "Run not found."
            }
          }
        }
      },
      "/projects/{projectId}/runs/{runId}/artifacts": {
        get: {
          summary: "List artifact files for a run",
          parameters: [
            pathParameter("projectId", "Artifact project id."),
            pathParameter("runId", "Run id such as run-001.")
          ],
          responses: {
            "200": {
              description: "Artifact file summaries."
            },
            "404": {
              description: "Run not found."
            }
          }
        }
      },
      "/projects/{projectId}/runs/{runId}/files/{artifactPath}": {
        get: {
          summary: "Download or stream an artifact file",
          parameters: [
            pathParameter("projectId", "Artifact project id."),
            pathParameter("runId", "Run id such as run-001."),
            pathParameter("artifactPath", "Artifact path relative to the run.")
          ],
          responses: {
            "200": {
              description: "Artifact file."
            },
            "206": {
              description: "Partial file content for media range requests."
            },
            "404": {
              description: "Artifact file not found."
            }
          }
        }
      },
      "/workflow/run": {
        post: {
          summary: "Run the workflow pipeline",
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  properties: {
                    workflowPath: { type: "string" },
                    sourcePath: { type: "string" },
                    configPath: { type: "string" },
                    artifactsRoot: { type: "string" },
                    runId: { type: "string" },
                    dryRun: { type: "boolean" },
                    headed: { type: "boolean" },
                    storageStatePath: { type: "string" },
                    plannerModel: { type: "string" },
                    discoveryModel: { type: "string" },
                    voiceModel: { type: "string" },
                    voice: { type: "string" },
                    ffmpegBinary: { type: "string" },
                    configOverrides: { type: "object" }
                  }
                }
              }
            }
          },
          responses: {
            "200": {
              description: "Pipeline run result."
            },
            "500": {
              description: "Pipeline failed; response includes the pipeline report."
            }
          }
        }
      },
      "/transcripts/extract": {
        post: {
          summary: "Extract transcript text from uploaded source files",
          parameters: [
            queryParameter("filename", "Original transcript filename.")
          ],
          requestBody: {
            required: true,
            content: {
              "text/plain": {
                schema: { type: "string", format: "binary" }
              },
              "application/pdf": {
                schema: { type: "string", format: "binary" }
              },
              "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
                schema: { type: "string", format: "binary" }
              }
            }
          },
          responses: {
            "200": {
              description: "Extracted transcript text and metadata."
            },
            "400": {
              description: "Unsupported or unreadable transcript file."
            },
            "413": {
              description: "Transcript file too large."
            }
          }
        }
      }
    }
  };
}

export function renderApiDocsHtml(): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Training Video Agent API</title>
    <style>
      :root {
        color-scheme: light;
        font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #20242c;
        background: #f4f6f8;
      }
      body {
        margin: 0;
        padding: 32px;
      }
      main {
        max-width: 1080px;
        margin: 0 auto;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 32px;
        letter-spacing: 0;
      }
      p {
        color: #687385;
      }
      a {
        color: #2764d8;
        font-weight: 750;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 24px;
        background: #ffffff;
        border: 1px solid #d9dee7;
        border-radius: 8px;
        overflow: hidden;
      }
      th,
      td {
        padding: 12px 14px;
        border-bottom: 1px solid #d9dee7;
        text-align: left;
        vertical-align: top;
      }
      th {
        color: #687385;
        font-size: 12px;
        text-transform: uppercase;
      }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
        font-size: 13px;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Training Video Agent API</h1>
      <p>OpenAPI JSON is available at <a href="/api/openapi.json">/api/openapi.json</a>.</p>
      <table>
        <thead>
          <tr>
            <th>Method</th>
            <th>Path</th>
            <th>Summary</th>
          </tr>
        </thead>
        <tbody id="routes"></tbody>
      </table>
    </main>
    <script>
      fetch("/api/openapi.json")
        .then((response) => response.json())
        .then((spec) => {
          const rows = [];
          for (const [path, methods] of Object.entries(spec.paths)) {
            for (const [method, operation] of Object.entries(methods)) {
              rows.push([method.toUpperCase(), "/api" + path, operation.summary || ""]);
            }
          }
          document.querySelector("#routes").innerHTML = rows
            .map(([method, path, summary]) => "<tr><td><code>" + method + "</code></td><td><code>" + path + "</code></td><td>" + summary + "</td></tr>")
            .join("");
        });
    </script>
  </body>
</html>`;
}

function pathParameter(name: string, description: string): Record<string, unknown> {
  return {
    name,
    in: "path",
    required: true,
    description,
    schema: {
      type: "string"
    }
  };
}

function queryParameter(name: string, description: string): Record<string, unknown> {
  return {
    name,
    in: "query",
    required: false,
    description,
    schema: {
      type: "string"
    }
  };
}
