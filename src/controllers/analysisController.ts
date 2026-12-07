import { Response } from "express";
import { AuthenticatedRequest } from "../utils/types.js";
import { gameHistoryService } from "../services/gameHistoryService.js";
import { analyzeGame } from "../services/analysisService.js";

// In-memory cache on top of DB persistence to avoid repeated reads
const analysisCache = new Map<string, object>();

class AnalysisController {
  /**
   * POST /api/games/:gameId/analyze
   * Returns persisted Stockfish analysis if already saved in DB; otherwise runs
   * analysis on every move, saves it to DB, and returns classifications + comments.
   */
  static analyze = async (req: AuthenticatedRequest, res: Response) => {
    try {
      if (!req.user) return res.status(401).json({ message: "Unauthorized" });

      const { gameId } = req.params;

      // Access check — must be a participant
      const game = await gameHistoryService.getGameById(gameId);
      if (!game) return res.status(404).json({ message: "Game not found" });

      const uid = Number(req.user.userId);
      const isParticipant =
        game.whiteUserId === uid ||
        game.blackUserId === uid;
      if (!isParticipant) {
        return res.status(403).json({ message: "Access denied" });
      }

      // Return cached or persisted DB analysis if available
      if (analysisCache.has(gameId)) {
        return res.json({ analysis: analysisCache.get(gameId), cached: true });
      }

      if (game.analysis) {
        const persisted = game.analysis as object;
        analysisCache.set(gameId, persisted);
        return res.json({ analysis: persisted, cached: true });
      }

      const moves = game.moveHistory as { from: string; to: string; promotion?: string }[];
      if (!moves || moves.length === 0) {
        return res.status(400).json({ message: "No moves to analyze" });
      }

      console.log(`Starting analysis of game ${gameId} (${moves.length} moves)...`);
      const analysis = await analyzeGame(moves);

      await gameHistoryService.saveGameAnalysis(gameId, analysis);
      analysisCache.set(gameId, analysis);
      console.log(`Analysis of game ${gameId} complete and saved to DB.`);

      res.json({ analysis });
    } catch (error) {
      console.error("Analysis error:", error);
      res.status(500).json({ message: "Analysis failed", error: String(error) });
    }
  };
}

export default AnalysisController;
