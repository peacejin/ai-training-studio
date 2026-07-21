import type { Locator, Page } from "playwright";
import type { WorkflowLocator } from "../schema/workflow";

export function resolveLocator(page: Page, locator: WorkflowLocator): Locator {
  switch (locator.type) {
    case "role":
      return page.getByRole(locator.role as never, {
        exact: locator.exact,
        name: locator.name
      });

    case "label":
      return page.getByLabel(locator.text, { exact: locator.exact });

    case "placeholder":
      return page.getByPlaceholder(locator.text, { exact: locator.exact });

    case "text":
      return page.getByText(locator.text, { exact: locator.exact });

    case "testId":
      return page.getByTestId(locator.value);

    case "css":
      return page.locator(locator.selector);

    default:
      return assertNever(locator);
  }
}

export function locatorToString(locator: WorkflowLocator): string {
  switch (locator.type) {
    case "role":
      return `role=${locator.role}${locator.name ? ` name="${locator.name}"` : ""}`;
    case "label":
      return `label="${locator.text}"`;
    case "placeholder":
      return `placeholder="${locator.text}"`;
    case "text":
      return `text="${locator.text}"`;
    case "testId":
      return `testId="${locator.value}"`;
    case "css":
      return `css="${locator.selector}"`;
    default:
      return assertNever(locator);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unsupported locator: ${JSON.stringify(value)}`);
}
