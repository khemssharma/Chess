-- AlterTable: persist post-game Stockfish analysis
ALTER TABLE "Game" ADD COLUMN "analysis" JSONB;
ALTER TABLE "Game" ADD COLUMN "analyzedAt" TIMESTAMP(3);
