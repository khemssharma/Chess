import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";

// Minimal stand-in for a ws WebSocket: just enough for GameManager to read
// messages from it and send replies to it.
class FakeSocket extends EventEmitter {
  readyState = 1; // WebSocket.OPEN
  sent: string[] = [];

  send(data: string) {
    this.sent.push(data);
  }

  receive(message: object) {
    this.emit("message", Buffer.from(JSON.stringify(message)));
  }
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Build a GameManager with Redis disabled, so matchmaking is purely local
// unless a test stubs the Redis calls itself.
async function makeManager(): Promise<any> {
  // Run without Redis so matchmaking is purely local and the test is hermetic.
  const previousRedisHost = process.env.REDIS_HOST;
  process.env.REDIS_HOST = "";

  // GameManager starts a 20s ownership-refresh interval; stub it while the
  // manager is constructed so the test process can exit once it finishes.
  const realSetInterval = globalThis.setInterval;
  globalThis.setInterval = (() => ({ unref() {} })) as unknown as typeof setInterval;

  try {
    const { GameManager } = await import("./GameManager.js");
    return new GameManager();
  } finally {
    globalThis.setInterval = realSetInterval;
    if (previousRedisHost === undefined) delete process.env.REDIS_HOST;
    else process.env.REDIS_HOST = previousRedisHost;
  }
}

const initGame = (payload: object = {}) => ({
  type: "init_game",
  payload: { timeControl: 10, ...payload },
});

function endGames(manager: any) {
  for (const game of manager.gamesById.values()) game.cleanup();
}

test("a registered user's second connection is not matched against their first", async () => {
  const manager = await makeManager();
  try {
    const firstTab = new FakeSocket();
    const secondTab = new FakeSocket();
    manager.addUser(firstTab, 42);
    manager.addUser(secondTab, 42);

    firstTab.receive(initGame());
    await delay(20);
    secondTab.receive(initGame());
    await delay(20);

    assert.equal(
      manager.gamesById.size,
      0,
      `expected no game between two connections of user 42, got ${manager.gamesById.size} game(s)`
    );
    assert.ok(
      secondTab.sent.some((m) => m.includes('"WAITING"')),
      "expected the second connection to be queued and sent WAITING"
    );
    assert.ok(
      firstTab.sent.some((m) => m.includes('"WAITING_REPLACED"')),
      "expected the replaced first connection to be told its search moved"
    );
  } finally {
    endGames(manager);
  }
});

test("an anonymous guest's second tab (same playerId) is not matched against the first", async () => {
  const manager = await makeManager();
  try {
    const firstTab = new FakeSocket();
    const secondTab = new FakeSocket();
    manager.addUser(firstTab, null);
    manager.addUser(secondTab, null);

    firstTab.receive(initGame({ playerId: "guest-7" }));
    await delay(20);
    secondTab.receive(initGame({ playerId: "guest-7" }));
    await delay(20);

    assert.equal(
      manager.gamesById.size,
      0,
      `expected no game between two tabs of guest guest-7, got ${manager.gamesById.size} game(s)`
    );
    assert.ok(
      secondTab.sent.some((m) => m.includes('"WAITING"')),
      "expected the second tab to be queued and sent WAITING"
    );
  } finally {
    endGames(manager);
  }
});

test("a Redis pending entry belonging to the same player is not matched", async () => {
  const manager = await makeManager();
  const { redisService } = await import("./RedisService.js");
  const realConsume = redisService.consumePendingPlayer;
  const realSetPending = redisService.setPendingPlayer;
  const restored: unknown[] = [];

  // Redis hands back this player's own waiting entry (e.g. from an earlier
  // queue request); it must be put back, not matched against itself.
  const ownEntry = { playerId: "guest-9", dbUserId: null, timeControl: 10, timestamp: Date.now() };
  redisService.consumePendingPlayer = async () => ({ ...ownEntry });
  redisService.setPendingPlayer = async (_key: string, data: unknown) => {
    restored.push(data);
  };

  try {
    const socket = new FakeSocket();
    manager.addUser(socket, null);

    socket.receive(initGame({ playerId: "guest-9" }));
    await delay(20);

    assert.equal(
      manager.gamesById.size,
      0,
      `expected no game against the player's own Redis entry, got ${manager.gamesById.size} game(s)`
    );
    assert.ok(restored.length >= 1, "expected the own Redis entry to be put back");
    assert.ok(
      socket.sent.some((m) => m.includes('"WAITING"')),
      "expected the player to be queued and sent WAITING"
    );
  } finally {
    redisService.consumePendingPlayer = realConsume;
    redisService.setPendingPlayer = realSetPending;
    endGames(manager);
  }
});
