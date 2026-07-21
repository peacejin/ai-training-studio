export interface UnifiedDiffOptions {
  fromFile: string;
  toFile: string;
}

type DiffOp = "same" | "remove" | "add";

interface DiffLine {
  op: DiffOp;
  text: string;
}

export function createUnifiedDiff(
  oldText: string,
  newText: string,
  options: UnifiedDiffOptions
): string {
  if (oldText === newText) {
    return `No differences between ${options.fromFile} and ${options.toFile}.\n`;
  }

  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const diffLines = diffByLine(oldLines, newLines);

  return [
    `--- ${options.fromFile}`,
    `+++ ${options.toFile}`,
    `@@ -1,${oldLines.length} +1,${newLines.length} @@`,
    ...diffLines.map(formatDiffLine)
  ].join("\n") + "\n";
}

function splitLines(text: string): string[] {
  const normalized = text.endsWith("\n") ? text.slice(0, -1) : text;
  return normalized.length === 0 ? [] : normalized.split("\n");
}

function diffByLine(oldLines: string[], newLines: string[]): DiffLine[] {
  const table = buildLcsTable(oldLines, newLines);
  const output: DiffLine[] = [];
  let oldIndex = 0;
  let newIndex = 0;

  while (oldIndex < oldLines.length && newIndex < newLines.length) {
    if (oldLines[oldIndex] === newLines[newIndex]) {
      output.push({ op: "same", text: oldLines[oldIndex] });
      oldIndex += 1;
      newIndex += 1;
    } else if (table[oldIndex + 1][newIndex] >= table[oldIndex][newIndex + 1]) {
      output.push({ op: "remove", text: oldLines[oldIndex] });
      oldIndex += 1;
    } else {
      output.push({ op: "add", text: newLines[newIndex] });
      newIndex += 1;
    }
  }

  while (oldIndex < oldLines.length) {
    output.push({ op: "remove", text: oldLines[oldIndex] });
    oldIndex += 1;
  }

  while (newIndex < newLines.length) {
    output.push({ op: "add", text: newLines[newIndex] });
    newIndex += 1;
  }

  return output;
}

function buildLcsTable(oldLines: string[], newLines: string[]): number[][] {
  const table = Array.from({ length: oldLines.length + 1 }, () =>
    Array.from({ length: newLines.length + 1 }, () => 0)
  );

  for (let oldIndex = oldLines.length - 1; oldIndex >= 0; oldIndex -= 1) {
    for (let newIndex = newLines.length - 1; newIndex >= 0; newIndex -= 1) {
      table[oldIndex][newIndex] =
        oldLines[oldIndex] === newLines[newIndex]
          ? table[oldIndex + 1][newIndex + 1] + 1
          : Math.max(table[oldIndex + 1][newIndex], table[oldIndex][newIndex + 1]);
    }
  }

  return table;
}

function formatDiffLine(line: DiffLine): string {
  switch (line.op) {
    case "same":
      return ` ${line.text}`;
    case "remove":
      return `-${line.text}`;
    case "add":
      return `+${line.text}`;
    default:
      return assertNever(line.op);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unsupported diff op: ${String(value)}`);
}
