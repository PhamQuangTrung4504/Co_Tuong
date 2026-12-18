export type Color = 'w' | 'b';

export type PieceType = 'k' | 'a' | 'b' | 'n' | 'r' | 'c' | 'p';

export type GameMode = 'xiangqi' | 'banqi';

export type RepetitionRule = 'asian-rules' | 'draw-on-repetition';

export interface Piece {
  type: PieceType;
  color: Color;
}

export interface Square {
  file: number; // 0..8 (a..i)
  rank: number; // 0..9 (0 = Red home, 9 = Black home)
}

export interface Move {
  from: Square;
  to: Square;
}

export type GameOutcome = 'w' | 'b' | 'draw';

export type TerminationReason =
  | 'checkmate'
  | 'stalemate'
  | 'perpetual-check'
  | 'perpetual-chase'
  | 'repetition'
  | 'sixty-move'
  | 'insufficient'
  | 'agreed-draw'
  | 'resign'
  | 'timeout-turn'
  | 'timeout-total';

export type IllegalMoveCode =
  | 'game-over'
  | 'out-of-bounds'
  | 'no-piece'
  | 'wrong-turn'
  | 'same-square'
  | 'capture-own'
  | 'general-palace'
  | 'general-pattern'
  | 'advisor-palace'
  | 'advisor-pattern'
  | 'elephant-river'
  | 'elephant-eye'
  | 'elephant-pattern'
  | 'horse-leg'
  | 'horse-pattern'
  | 'chariot-blocked'
  | 'chariot-pattern'
  | 'cannon-jump-empty'
  | 'cannon-screen'
  | 'cannon-pattern'
  | 'soldier-backward'
  | 'soldier-side-before-river'
  | 'soldier-pattern'
  | 'flying-general'
  | 'still-in-check'
  | 'self-check';

export interface MoveValidationResult {
  valid: boolean;
  code?: IllegalMoveCode;
  title?: string;
  message?: string;
}

export interface GameStatus {
  over: boolean;
  winner: GameOutcome | null;
  reason: TerminationReason | null;
  inCheck: boolean;
  legalMoveCount: number;
}

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function squareIndex(file: number, rank: number): number {
  return rank * 9 + file;
}

export function indexToSquare(index: number): Square {
  return {
    file: index % 9,
    rank: Math.floor(index / 9),
  };
}

export function isValidSquare(file: number, rank: number): boolean {
  return file >= 0 && file <= 8 && rank >= 0 && rank <= 9;
}

export function squaresEqual(a: Square, b: Square): boolean {
  return a.file === b.file && a.rank === b.rank;
}

export function isInsidePalace(file: number, rank: number, color: Color): boolean {
  if (file < 3 || file > 5) return false;
  return color === 'w' ? rank >= 0 && rank <= 2 : rank >= 7 && rank <= 9;
}

export function isOwnHalf(rank: number, color: Color): boolean {
  return color === 'w' ? rank <= 4 : rank >= 5;
}
