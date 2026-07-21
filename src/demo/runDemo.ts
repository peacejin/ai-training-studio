import { loadWorkflowFromFile, runWorkflow } from "../executor/workflow-runner";
import { startDemoServer } from "./server";

async function main(): Promise<void> {
  const server = await startDemoServer(0);

  try {
    const demoUrl = `${server.url}/demo-crm.html`;
    const workflow = await loadWorkflowFromFile("workflows/search-client/workflow.json");
    const demoWorkflow = {
      ...workflow,
      steps: workflow.steps.map((step) =>
        step.id === "open-demo-crm" && step.action.type === "goto"
          ? {
              ...step,
              action: {
                ...step.action,
                url: demoUrl
              }
            }
          : step
      )
    };

    console.log(`Demo CRM: ${demoUrl}`);
    const result = await runWorkflow(demoWorkflow, {
      outputDir: "outputs/recordings"
    });

    console.log(`Workflow: ${result.workflowId}`);
    for (const step of result.steps) {
      console.log(`- ${step}`);
    }

    if (result.videoPath) {
      console.log(`Video: ${result.videoPath}`);
    }

    if (result.reportPath) {
      console.log(`Report: ${result.reportPath}`);
    }
  } finally {
    await server.close();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[demo] ${message}`);
  process.exitCode = 1;
});
