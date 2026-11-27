export interface ChessPuzzlePreset {
  id: string;
  name: string;
  shortLabel: string;
  fen: string;
  maxPlies: number;
  prompt: string;
}

export const CHESS_PUZZLE_PRESETS: ChessPuzzlePreset[] = [
  {
    id: "opera-mate-2",
    name: "Morphy's Opera Mate (Mate in 2)",
    shortLabel: "Opera Mate #2",
    fen: "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16",
    maxPlies: 3,
    prompt:
      "Find White's forced mate-in-2 from Paul Morphy's Opera Game position. Pay only after deterministic chess rules verify every legal move and checkmate."
  },
  {
    id: "back-rank-mate-2",
    name: "Double-Rook Back-Rank Mate (Mate in 2)",
    shortLabel: "Back-Rank #2",
    fen: "3r2k1/5ppp/8/8/8/8/4RPPP/4R1K1 w - - 0 1",
    maxPlies: 3,
    prompt:
      "Find White's forced back-rank checkmate in 2 moves. Pay only after every move is deterministically verified legal and ends in checkmate."
  },
  {
    id: "scholars-mate-1",
    name: "Scholar's Mate Finish (Mate in 1)",
    shortLabel: "Scholar's #1",
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    maxPlies: 1,
    prompt:
      "Find White's immediate checkmate in 1 move. Pay only after deterministic chess engine verification confirms checkmate."
  }
];

