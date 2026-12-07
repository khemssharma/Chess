// Regression test for issue #108: the analysis board must not be taller than the viewport.
// The board's square container in GameReplay.tsx must be capped by the viewport height.
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../screens/GameReplay.tsx", import.meta.url), "utf8");

const boardLine = source.split("\n").find((line) => line.includes('className="flex-1 aspect-square"'));
if (!boardLine) {
  throw new Error("Could not find the analysis board container in GameReplay.tsx");
}

if (!/maxWidth:\s*"min\(100%,\s*max\(\s*\d+rem,\s*calc\(100vh\s*-\s*\d+rem\)\)\)"/.test(boardLine)) {
  throw new Error(
    `Expected analysis board to be capped by viewport height with a minimum size (maxWidth min(100%, max(<n>rem, calc(100vh - <n>rem)))), got: ${boardLine.trim()}`
  );
}

console.log("analysis board size test passed");
