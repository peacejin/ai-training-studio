import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright";
import { discoverWorkflowOnPage } from "../src/discovery/discovery-runner";
import {
  StagehandDiscoveryProvider,
  buildObserveInstruction,
  type StagehandLike
} from "../src/discovery/stagehand-discovery-provider";
import type { LocatorDiscoveryProvider } from "../src/discovery/types";
import {
  getRequiredLocatorSpec,
  type LocatorResolver
} from "../src/resolver/locator-resolver";
import { parseWorkflowJson } from "../src/schema/workflow";

test("StagehandDiscoveryProvider calls observe and maps returned actions to candidate locators", async () => {
  const calls: string[] = [];
  const fakeStagehand: StagehandLike = {
    async init() {
      calls.push("init");
    },
    async observe(instruction) {
      calls.push(instruction);
      return [
        {
          selector: "xpath=/html/body/button[1]",
          description: "Find Client button",
          method: "click",
          arguments: []
        }
      ];
    },
    async close() {
      calls.push("close");
    }
  };
  const provider = new StagehandDiscoveryProvider({
    stagehand: fakeStagehand
  });
  const workflow = parseWorkflowJson({
    id: "stagehand-provider-test",
    title: "Stagehand provider test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "find-client",
        title: "Find client",
        narration: "Find the client search control.",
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

  const candidates = await provider.discover(
    workflow.steps[0],
    {} as unknown as Page
  );
  await provider.close();

  assert.equal(calls[0], "init");
  assert.match(calls[1], /Only observe the current page/);
  assert.match(calls[1], /Do not click/);
  assert.equal(calls[2], "close");
  assert.deepEqual(candidates, [
    {
      type: "xpath",
      confidence: 0.85,
      strategy: "stagehand.observe",
      description: "Find Client button",
      playwrightLocator: 'page.locator("xpath=/html/body/button[1]")',
      reason:
        "Stagehand observe suggested a click candidate for step find-client. Human approval is required before updating workflow.json."
    }
  ]);
});

test("buildObserveInstruction includes high-risk no-action guardrails", () => {
  const workflow = parseWorkflowJson({
    id: "high-risk-instruction-test",
    title: "High risk instruction test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "approve-trade",
        risk: "high",
        action: {
          type: "click",
          locator: {
            type: "role",
            role: "button",
            name: "Approve Trade"
          }
        }
      }
    ]
  });

  const instruction = buildObserveInstruction(workflow.steps[0]);

  assert.match(instruction, /Risk: high/);
  assert.match(instruction, /Do not click/);
  assert.match(instruction, /Only observe/);
});

test("discoverWorkflowOnPage calls discovery provider when resolver probe fails", async () => {
  const calls: string[] = [];
  const failingLocator = {
    first() {
      calls.push("first");
      return this;
    },
    async waitFor() {
      calls.push("waitFor");
      throw new Error("locator not visible");
    },
    async click() {
      throw new Error("click should not be called during discovery");
    },
    async fill() {
      throw new Error("fill should not be called during discovery");
    }
  } as unknown as Locator;
  const page = {
    goto: async (url: string) => {
      calls.push(`goto:${url}`);
    },
    waitForTimeout: async (durationMs: number) => {
      calls.push(`wait:${durationMs}`);
    }
  } as unknown as Page;
  const resolver: LocatorResolver = {
    async resolve(_page, step) {
      calls.push(`resolve:${step.id}`);
      return {
        locator: failingLocator,
        locatorSpec: getRequiredLocatorSpec(step),
        source: "workflow",
        stepId: step.id,
        description: "original locator"
      };
    }
  };
  const provider: LocatorDiscoveryProvider = {
    async discover(step) {
      calls.push(`discover:${step.id}`);
      return [
        {
          type: "text",
          confidence: 0.75,
          strategy: "test-provider",
          description: "Quick Search control",
          playwrightLocator: 'page.getByText("Quick Search")',
          reason: "Suggested by test provider."
        }
      ];
    }
  };
  const workflow = parseWorkflowJson({
    id: "discovery-runner-test",
    title: "Discovery runner test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "open-demo",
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
          durationMs: 10
        }
      },
      {
        id: "search-client",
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

  const report = await discoverWorkflowOnPage(
    page,
    workflow,
    "workflow.json",
    "locator-candidates.json",
    {
      locatorResolver: resolver,
      discoveryProvider: provider,
      existingLocatorTimeoutMs: 1
    }
  );

  assert.deepEqual(calls, [
    "goto:http://127.0.0.1:4173/demo-crm.html",
    "wait:10",
    "resolve:search-client",
    "first",
    "waitFor",
    "discover:search-client"
  ]);
  assert.equal(report.requiresHumanApproval, true);
  assert.equal(report.steps[0].status, "navigated");
  assert.equal(report.steps[1].status, "waited");
  assert.equal(report.steps[2].status, "candidates_generated");
  assert.equal(report.steps[2].candidates[0].description, "Quick Search control");
});

test("discoverWorkflowOnPage records existing locator success without provider discovery", async () => {
  const calls: string[] = [];
  const visibleLocator = {
    first() {
      calls.push("first");
      return this;
    },
    async waitFor() {
      calls.push("waitFor");
    }
  } as unknown as Locator;
  const page = {} as unknown as Page;
  const resolver: LocatorResolver = {
    async resolve(_page, step) {
      calls.push(`resolve:${step.id}`);
      return {
        locator: visibleLocator,
        locatorSpec: getRequiredLocatorSpec(step),
        source: "workflow",
        stepId: step.id,
        description: "original locator"
      };
    }
  };
  const provider: LocatorDiscoveryProvider = {
    async discover() {
      throw new Error("discovery should not be called");
    }
  };
  const workflow = parseWorkflowJson({
    id: "existing-locator-test",
    title: "Existing locator test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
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
          timeoutMs: 1000
        }
      }
    ]
  });

  const report = await discoverWorkflowOnPage(
    page,
    workflow,
    "workflow.json",
    "locator-candidates.json",
    {
      locatorResolver: resolver,
      discoveryProvider: provider
    }
  );

  assert.deepEqual(calls, ["resolve:confirm-cases", "first", "waitFor"]);
  assert.equal(report.steps[0].status, "existing_locator_found");
  assert.equal(report.steps[0].existingLocator, 'text="Open cases"');
});
