import type { Color, Move, PieceType } from '../types';

export interface BanqiPiece {
  id: string;
  color: Color;
  slotType: PieceType;
  actualType: PieceType;
  revealed: boolean;
}

/**
 * Public view passed across the information barrier to the Banqi AI and UI.
 * Unrevealed pieces strictly omit `actualType` so hidden-identity cheating is impossible by type.
 */
export interface PublicBanqiPiece {
  id: string;
  color: Color;
  slotType: PieceType;
  revealed: boolean;
  actualType: PieceType | null;
}

export type HiddenPoolCounts = Record<Exclude<PieceType, 'k'>, number>;

export interface PublicBanqiView {
  board: ReadonlyArray<PublicBanqiPiece | null>;
  turn: Color;
  halfmoveClock: number;
  fullmoveNumber: number;
  hiddenPool: Record<Color, HiddenPoolCounts>;
  captured: {
    w: Array<{ slotType: PieceType; actualType: PieceType; wasHidden: boolean }>;
    b: Array<{ slotType: PieceType; actualType: PieceType; wasHidden: boolean }>;
  };
  recentPositionKeys: string[];
}

export interface BanqiMoveRecord {
  ucci: string;
  notation: string;
  move: Move;
  movedPieceId: string;
  color: Color;
  slotTypeUsed: PieceType;
  revealedType: PieceType | null;
  wasHiddenMove: boolean;
  captured: {
    id: string;
    color: Color;
    slotType: PieceType;
    actualType: PieceType;
    wasHidden: boolean;
  } | null;
  check: boolean;
}
