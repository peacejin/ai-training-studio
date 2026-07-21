import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright";
import { executeWorkflowStep } from "../src/executor/step-executor";
import {
  getRequiredLocatorSpec,
  type LocatorResolver
} from "../src/resolver/locator-resolver";
import { parseWorkflowJson } from "../src/schema/workflow";

test("executor sends click, fill, and assertVisible actions through the locator resolver", async () => {
  const calls: string[] = [];
  const resolvedStepIds: string[] = [];
  const page = {
    waitForTimeout: async (durationMs: number) => {
      calls.push(`wait:${durationMs}`);
    },
    goto: async () => {
      calls.push("goto");
    }
  } as unknown as Page;
  const locator = {
    click: async () => {
      calls.push("click");
    },
    fill: async (value: string) => {
      calls.push(`fill:${value}`);
    },
    waitFor: async (options: { timeout?: number }) => {
      calls.push(`visible:${options.timeout}`);
    }
  } as unknown as Locator;
  const resolver: LocatorResolver = {
    async resolve(_page, step) {
      resolvedStepIds.push(step.id);
      return {
        locator,
        locatorSpec: getRequiredLocatorSpec(step),
        source: "workflow",
        stepId: step.id,
        description: step.id
      };
    }
  };
  const workflow = parseWorkflowJson({
    id: "executor-resolver-test",
    title: "Executor resolver test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "click-result",
        risk: "safe",
        action: {
          type: "click",
          locator: {
            type: "text",
            text: "Training Client"
          }
        }
      },
      {
        id: "fill-search",
        risk: "safe",
        action: {
          type: "fill",
          locator: {
            type: "placeholder",
            text: "Search"
          },
          value: "Training Client"
        }
      },
      {
        id: "confirm-cases",
        risk: "safe",
        action: {
          type: "assertVisible",
          locator: {
            type: "text",
            text: "Open cases",
            exact: true
          },
          timeoutMs: 2500
        }
      }
    ]
  });

  for (const step of workflow.steps) {
    await executeWorkflowStep(page, step, { locatorResolver: resolver });
  }

  assert.deepEqual(resolvedStepIds, [
    "click-result",
    "fill-search",
    "confirm-cases"
  ]);
  assert.deepEqual(calls, [
    "click",
    "fill:Training Client",
    "visible:2500"
  ]);
});

test("executor does not use the locator resolver for goto or wait actions", async () => {
  const calls: string[] = [];
  const page = {
    waitForTimeout: async (durationMs: number) => {
      calls.push(`wait:${durationMs}`);
    },
    goto: async (url: string) => {
      calls.push(`goto:${url}`);
    }
  } as unknown as Page;
  const resolver: LocatorResolver = {
    async resolve() {
      throw new Error("resolver should not be called");
    }
  };
  const workflow = parseWorkflowJson({
    id: "no-locator-test",
    title: "No locator test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "open",
        risk: "safe",
        action: {
          type: "goto",
          url: "http://127.0.0.1:4173/demo-crm.html"
        }
      },
      {
        id: "pause",
        risk: "safe",
        action: {
          type: "wait",
          durationMs: 25
        }
      }
    ]
  });

  for (const step of workflow.steps) {
    await executeWorkflowStep(page, step, { locatorResolver: resolver });
  }

  assert.deepEqual(calls, [
    "goto:http://127.0.0.1:4173/demo-crm.html",
    "wait:25"
  ]);
});

test("executor lets the resolver recover from a failed locator action", async () => {
  const calls: string[] = [];
  const page = {
    waitForTimeout: async () => undefined,
    goto: async () => undefined
  } as unknown as Page;
  const failingLocator = {
    click: async () => {
      calls.push("first-click");
      throw new Error("locator not found");
    }
  } as unknown as Locator;
  const recoveredLocator = {
    click: async () => {
      calls.push("recovered-click");
    }
  } as unknown as Locator;
  const resolver: LocatorResolver = {
    async resolve(_page, step) {
      return {
        locator: failingLocator,
        locatorSpec: getRequiredLocatorSpec(step),
        source: "workflow",
        stepId: step.id,
        description: "original"
      };
    },
    async resolveAfterFailure(context) {
      calls.push(`recover:${context.step.id}`);
      return {
        locator: recoveredLocator,
        locatorSpec: context.previousResolution.locatorSpec,
        source: "fallback",
        stepId: context.step.id,
        description: "recovered"
      };
    }
  };
  const workflow = parseWorkflowJson({
    id: "recovery-test",
    title: "Recovery test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "click-recoverable",
        risk: "safe",
        action: {
          type: "click",
          locator: {
            type: "role",
            role: "button",
            name: "Search"
          }
        }
      }
    ]
  });

  await executeWorkflowStep(page, workflow.steps[0], {
    locatorResolver: resolver
  });

  assert.deepEqual(calls, [
    "first-click",
    "recover:click-recoverable",
    "recovered-click"
  ]);
});
