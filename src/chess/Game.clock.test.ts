import { test } from "node:test";
import assert from "node:assert/strict";
import { Game } from "./Game.js";

test("white clock keeps running while the black player is disconnected", async () => {
  const game = new Game("p1", "p2", null, null, 10);
  try {
    game.opponentDisconnected("p2");
    const before = game.player1TimeRemaining!;
    await new Promise((resolve) => setTimeout(resolve, 500));
    const after = game.player1TimeRemaining!;
    assert.ok(
      after < before,
      `expected white clock to run while opponent is away, before=${before} after=${after}`
    );
  } finally {
    game.cleanup();
  }
});
