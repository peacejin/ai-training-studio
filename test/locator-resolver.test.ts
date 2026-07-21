import assert from "node:assert/strict";
import { test } from "node:test";
import type { Locator, Page } from "playwright";
import {
  StaticWorkflowLocatorResolver,
  getRequiredLocatorSpec,
  getStepLocatorSpec,
  stepUsesLocator
} from "../src/resolver/locator-resolver";
import { parseWorkflowJson } from "../src/schema/workflow";

test("static resolver resolves a full workflow step through its locator spec", async () => {
  const calls: Array<{
    method: string;
    role: string;
    name?: string;
    exact?: boolean;
  }> = [];
  const fakeLocator = {} as Locator;
  const page = {
    getByRole(role: string, options: { name?: string; exact?: boolean }) {
      calls.push({
        method: "getByRole",
        role,
        name: options.name,
        exact: options.exact
      });
      return fakeLocator;
    }
  } as unknown as Page;
  const workflow = parseWorkflowJson({
    id: "resolver-test",
    title: "Resolver test",
    application: "Demo CRM",
    dataPolicy: "synthetic_only",
    steps: [
      {
        id: "click-search",
        risk: "safe",
        action: {
          type: "click",
          locator: {
            type: "role",
            role: "button",
            name: "Search",
            exact: true
          }
        }
      }
    ]
  });

  const resolution = await new StaticWorkflowLocatorResolver().resolve(
    page,
    workflow.steps[0]
  );

  assert.equal(resolution.locator, fakeLocator);
  assert.equal(resolution.source, "workflow");
  assert.equal(resolution.stepId, "click-search");
  assert.equal(resolution.description, 'role=button name="Search"');
  assert.deepEqual(calls, [
    {
      method: "getByRole",
      role: "button",
      name: "Search",
      exact: true
    }
  ]);
});

test("step locator helpers distinguish locator and non-locator actions", () => {
  const workflow = parseWorkflowJson({
    id: "helper-test",
    title: "Helper test",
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
        id: "find-client",
        risk: "safe",
        action: {
          type: "fill",
          locator: {
            type: "placeholder",
            text: "Search"
          },
          value: "Training Client"
        }
      }
    ]
  });

  assert.equal(stepUsesLocator(workflow.steps[0]), false);
  assert.equal(getStepLocatorSpec(workflow.steps[0]), null);
  assert.throws(
    () => getRequiredLocatorSpec(workflow.steps[0]),
    /does not use a locator/
  );

  assert.equal(stepUsesLocator(workflow.steps[1]), true);
  assert.deepEqual(getRequiredLocatorSpec(workflow.steps[1]), {
    type: "placeholder",
    text: "Search"
  });
});
