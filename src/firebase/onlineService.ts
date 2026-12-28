import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
  onSnapshot,
} from 'firebase/firestore';
import {
  INITIAL_BOARD_FEN,
  algebraicToSquare,
  boardToFen,
  castlingToString,
  fenToBoard,
  serializeLastMove,
  stringToCastling,
} from '../game/fen';
import { formatMoveNotation, squareToAlgebraic } from '../game/engine';
import {
  decodeCooldowns,
  decodeVariantRules,
  encodeCooldowns,
  encodeVariantRules,
  isClassicRules,
} from '../game/rules';
import {
  BounceEdge,
  Color,
  GamePosition,
  Move,
  Piece,
  PieceType,
  VariantRules,
} from '../game/types';
import {
  OperationType,
  type User,
  db,
  handleFirestoreError,
} from './config';

export type TimeControlKey = '1+0' | '3+2' | '5+0' | '10+0' | 'untimed';

export const TIME_CONTROLS: Record<
  TimeControlKey,
  { label: string; group: string; baseMs: number; incrementMs: number }
> = {
  '1+0': { label: '1 min', group: 'Bullet', baseMs: 60_000, incrementMs: 0 },
  '3+2': { label: '3 | 2', group: 'Blitz', baseMs: 180_000, incrementMs: 2_000 },
  '5+0': { label: '5 min', group: 'Blitz', baseMs: 300_000, incrementMs: 0 },
  '10+0': { label: '10 min', group: 'Rapid', baseMs: 600_000, incrementMs: 0 },
  untimed: { label: 'Untimed', group: 'Casual', baseMs: 0, incrementMs: 0 },
};

export interface PlayerProfile {
  uid: string;
  displayName: string;
  photoURL: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  bounceWins: number;
  gamesPlayed: number;
  lastSettledGameId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OnlineLastMove {
  from: string;
  to: string;
  piece: PieceType;
  color: Color;
  notation: string;
  bounceSquare: string;
  bounceEdge: '' | BounceEdge;
  isKingCapture: boolean;
  captured: string;
  promotion: string;
}

export interface OnlineGame {
  id: string;
  creatorUid: string;
  hostColor: Color;
  whiteUid: string;
  whiteName: string;
  whiteRating: number;
  whitePhoto: string;
  blackUid: string;
  blackName: string;
  blackRating: number;
  blackPhoto: string;
  status: 'waiting' | 'active' | 'finished' | 'aborted';
  isPublic: boolean;
  rated: boolean;
  timeControl: TimeControlKey;
  baseTimeMs: number;
  incrementMs: number;
  whiteTimeMs: number;
  blackTimeMs: number;
  boardFen: string;
  turn: Color;
  fullMoveNumber: number;
  castling: string;
  enPassant: string;
  plyCount: number;
  capturedByWhite: string[];
  capturedByBlack: string[];
  hasLastMove: boolean;
  lastMove: OnlineLastMove | Record<string, never>;
  drawOfferBy: '' | Color;
  winner: '' | Color;
  endReason:
    | ''
    | 'king_capture'
    | 'bounce_king_capture'
    | 'resignation'
    | 'timeout'
    | 'draw_agreement'
    | 'stalemate'
    | 'aborted';
  rematchGameId: string;
  variantCode?: string;
  cooldownState?: string;
  turnStartedAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OnlineMoveRecord {
  id: string;
  ply: number;
  fullMoveNumber: number;
  turn: Color;
  playerUid: string;
  notation: string;
  from: string;
  to: string;
  piece: PieceType;
  captured: string;
  promotion: string;
  bounceSquare: string;
  bounceEdge: '' | BounceEdge;
  isKingCapture: boolean;
}

export interface OnlineChatMessage {
  id: string;
  authorUid: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp;
}

export function generateGameCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  const values = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(values);
    for (let i = 0; i < 6; i++) code += alphabet[values[i] % alphabet.length];
  } else {
    for (let i = 0; i < 6; i++) code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

export function sanitizeDisplayName(raw: string | null | undefined): string {
  const cleaned = (raw ?? 'Player').trim().replace(/\s+/g, ' ');
  return (cleaned || 'Player').slice(0, 40);
}

export function computeEloDelta(
  playerRating: number,
  opponentRating: number,
  result: 1 | 0.5 | 0
): number {
  const K = 32;
  const expected = 1 / (1 + Math.pow(10, (opponentRating - playerRating) / 400));
  const raw = Math.round(K * (result - expected));
  return Math.max(-45, Math.min(45, raw));
}

export function onlineGameToPosition(game: OnlineGame): GamePosition {
  const board = fenToBoard(game.boardFen);
  const castling = stringToCastling(game.castling);
  const enPassantTarget = game.enPassant ? algebraicToSquare(game.enPassant) : null;

  const capturedByWhite: Piece[] = (game.capturedByWhite || []).map((t) => ({
    type: t as PieceType,
    color: 'b',
  }));
  const capturedByBlack: Piece[] = (game.capturedByBlack || []).map((t) => ({
    type: t as PieceType,
    color: 'w',
  }));

  let lastMove: Move | null = null;
  if (game.hasLastMove && 'from' in game.lastMove) {
    const lm = game.lastMove;
    const fromSq = algebraicToSquare(lm.from);
    const toSq = algebraicToSquare(lm.to);
    if (fromSq && toSq) {
      const opp: Color = lm.color === 'w' ? 'b' : 'w';
      lastMove = {
        from: fromSq,
        to: toSq,
        piece: { type: lm.piece, color: lm.color },
        captured: lm.captured ? { type: lm.captured as PieceType, color: opp } : undefined,
        promotion: lm.promotion ? (lm.promotion as PieceType) : undefined,
        bounceSquare: lm.bounceSquare ? algebraicToSquare(lm.bounceSquare) ?? undefined : undefined,
        bounceEdge: lm.bounceEdge || undefined,
        isKingCapture: lm.isKingCapture,
      };
    }
  }

  return {
    board,
    turn: game.turn,
    fullMoveNumber: game.fullMoveNumber,
    castling,
    enPassantTarget,
    capturedByWhite,
    capturedByBlack,
    winner: game.winner ? game.winner : null,
    winningMove: game.winner ? lastMove : null,
    isDraw: game.status === 'finished' && game.winner === '',
    lastMove,
    rules: decodeVariantRules(game.variantCode),
    cooledEdges: decodeCooldowns(game.cooldownState),
  };
}

export async function ensureProfile(user: User): Promise<PlayerProfile> {
  const path = `profiles/${user.uid}`;
  const ref = doc(db, 'profiles', user.uid);
  const displayName = sanitizeDisplayName(user.displayName || user.email?.split('@')[0]);
  const photoURL = (user.photoURL ?? '').slice(0, 500);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as PlayerProfile;
      if (existing.displayName !== displayName || existing.photoURL !== photoURL) {
        await updateDoc(ref, {
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
        return { ...existing, displayName, photoURL };
      }
      return existing;
    }

    const newProfile = {
      uid: user.uid,
      displayName,
      photoURL,
      rating: 1200,
      wins: 0,
      losses: 0,
      draws: 0,
      bounceWins: 0,
      gamesPlayed: 0,
      lastSettledGameId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, newProfile);
    return {
      uid: user.uid,
      displayName,
      photoURL,
      rating: 1200,
      wins: 0,
      losses: 0,
      draws: 0,
      bounceWins: 0,
      gamesPlayed: 0,
      lastSettledGameId: '',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createOnlineGame(
  profile: PlayerProfile,
  options: {
    side: Color | 'random';
    timeControl: TimeControlKey;
    isPublic: boolean;
    rated: boolean;
    variantRules?: VariantRules;
  }
): Promise<string> {
  const gameId = generateGameCode();
  const path = `games/${gameId}`;
  const hostColor: Color =
    options.side === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : options.side;
  const tc = TIME_CONTROLS[options.timeControl];
  const rules = options.variantRules;
  const includeVariant = rules && !isClassicRules(rules);

  const payload: Record<string, unknown> = {
    id: gameId,
    creatorUid: profile.uid,
    hostColor,
    whiteUid: hostColor === 'w' ? profile.uid : '',
    whiteName: hostColor === 'w' ? profile.displayName : '',
    whiteRating: hostColor === 'w' ? profile.rating : 0,
    whitePhoto: hostColor === 'w' ? profile.photoURL : '',
    blackUid: hostColor === 'b' ? profile.uid : '',
    blackName: hostColor === 'b' ? profile.displayName : '',
    blackRating: hostColor === 'b' ? profile.rating : 0,
    blackPhoto: hostColor === 'b' ? profile.photoURL : '',
    status: 'waiting',
    isPublic: options.isPublic,
    rated: options.rated,
    timeControl: options.timeControl,
    baseTimeMs: tc.baseMs,
    incrementMs: tc.incrementMs,
    whiteTimeMs: tc.baseMs,
    blackTimeMs: tc.baseMs,
    boardFen: INITIAL_BOARD_FEN,
    turn: 'w',
    fullMoveNumber: 1,
    castling: 'KQkq',
    enPassant: '',
    plyCount: 0,
    capturedByWhite: [] as string[],
    capturedByBlack: [] as string[],
    hasLastMove: false,
    lastMove: {},
    drawOfferBy: '',
    winner: '',
    endReason: '',
    rematchGameId: '',
    turnStartedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (includeVariant && rules) {
    payload.variantCode = encodeVariantRules(rules);
    payload.cooldownState = '';
  }

  try {
    await setDoc(doc(db, 'games', gameId), payload);
    return gameId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function joinOnlineGame(
  gameId: string,
  profile: PlayerProfile
): Promise<OnlineGame | null> {
  const path = `games/${gameId}`;
  const ref = doc(db, 'games', gameId);

  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const game = snap.data() as OnlineGame;

    if (
      game.status !== 'waiting' ||
      game.creatorUid === profile.uid ||
      game.whiteUid === profile.uid ||
      game.blackUid === profile.uid
    ) {
      return game;
    }

    const patch =
      game.whiteUid === ''
        ? {
            whiteUid: profile.uid,
            whiteName: profile.displayName,
            whiteRating: profile.rating,
            whitePhoto: profile.photoURL,
            status: 'active',
            turnStartedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }
        : {
            blackUid: profile.uid,
            blackName: profile.displayName,
            blackRating: profile.rating,
            blackPhoto: profile.photoURL,
            status: 'active',
            turnStartedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

    await updateDoc(ref, patch);
    return { ...game, ...patch, status: 'active' } as OnlineGame;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function abortOnlineGame(gameId: string): Promise<void> {
  const path = `games/${gameId}`;
  try {
    await updateDoc(doc(db, 'games', gameId), {
      status: 'aborted',
      endReason: 'aborted',
      winner: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitOnlineMove(
  game: OnlineGame,
  playerUid: string,
  move: Move,
  nextPos: GamePosition,
  nextWhiteTimeMs: number,
  nextBlackTimeMs: number
): Promise<void> {
  const path = `games/${game.id}`;
  const nextPly = game.plyCount + 1;
  const moveId = String(nextPly).padStart(4, '0');
  const { notation } = formatMoveNotation(move);
  const serializedLast = serializeLastMove(nextPos.lastMove ?? move, notation);

  const isWin = Boolean(nextPos.winner);
  const isDraw = Boolean(nextPos.isDraw);
  const status = isWin || isDraw ? 'finished' : 'active';
  const winner = nextPos.winner ?? '';
  const endReason = isWin
    ? nextPos.lastMove?.bounceSquare
      ? 'bounce_king_capture'
      : 'king_capture'
    : isDraw
    ? 'stalemate'
    : '';

  const gameRef = doc(db, 'games', game.id);
  const moveRef = doc(db, 'games', game.id, 'moves', moveId);

  const safeWhiteMs = Number.isFinite(nextWhiteTimeMs)
    ? Math.max(0, Math.min(7_200_000, Math.round(nextWhiteTimeMs)))
    : 0;
  const safeBlackMs = Number.isFinite(nextBlackTimeMs)
    ? Math.max(0, Math.min(7_200_000, Math.round(nextBlackTimeMs)))
    : 0;

  const updatePayload: Record<string, unknown> = {
    boardFen: boardToFen(nextPos.board),
    turn: nextPos.turn,
    fullMoveNumber: nextPos.fullMoveNumber,
    castling: castlingToString(nextPos.castling),
    enPassant: nextPos.enPassantTarget ? squareToAlgebraic(nextPos.enPassantTarget) : '',
    plyCount: nextPly,
    capturedByWhite: nextPos.capturedByWhite.map((p) => p.type).slice(0, 16),
    capturedByBlack: nextPos.capturedByBlack.map((p) => p.type).slice(0, 16),
    hasLastMove: true,
    lastMove: serializedLast,
    whiteTimeMs: safeWhiteMs,
    blackTimeMs: safeBlackMs,
    drawOfferBy: '',
    status,
    winner,
    endReason,
    turnStartedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (nextPos.rules.wallCooldown || game.cooldownState !== undefined) {
    updatePayload.cooldownState = encodeCooldowns(nextPos.cooledEdges);
  }

  try {
    await updateDoc(gameRef, updatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  try {
    await setDoc(moveRef, {
      ply: nextPly,
      fullMoveNumber: game.fullMoveNumber,
      turn: game.turn,
      playerUid,
      notation: notation.slice(0, 16),
      from: serializedLast.from,
      to: serializedLast.to,
      piece: serializedLast.piece,
      captured: serializedLast.captured,
      promotion: serializedLast.promotion,
      bounceSquare: serializedLast.bounceSquare,
      bounceEdge: serializedLast.bounceEdge,
      isKingCapture: serializedLast.isKingCapture,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${path}/moves/${moveId}`);
  }
}

export async function resignOnlineGame(gameId: string, myColor: Color): Promise<void> {
  const path = `games/${gameId}`;
  const winner: Color = myColor === 'w' ? 'b' : 'w';
  try {
    await updateDoc(doc(db, 'games', gameId), {
      status: 'finished',
      winner,
      endReason: 'resignation',
      drawOfferBy: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function offerOrClearDraw(gameId: string, value: '' | Color): Promise<void> {
  const path = `games/${gameId}`;
  try {
    await updateDoc(doc(db, 'games', gameId), {
      drawOfferBy: value,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function acceptDrawOffer(gameId: string): Promise<void> {
  const path = `games/${gameId}`;
  try {
    await updateDoc(doc(db, 'games', gameId), {
      status: 'finished',
      winner: '',
      endReason: 'draw_agreement',
      drawOfferBy: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function claimTimeout(
  game: OnlineGame,
  timedOutColor: Color
): Promise<void> {
  const path = `games/${game.id}`;
  const winner: Color = timedOutColor === 'w' ? 'b' : 'w';
  try {
    await updateDoc(doc(db, 'games', game.id), {
      status: 'finished',
      winner,
      endReason: 'timeout',
      drawOfferBy: '',
      whiteTimeMs: timedOutColor === 'w' ? 0 : game.whiteTimeMs,
      blackTimeMs: timedOutColor === 'b' ? 0 : game.blackTimeMs,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createRematchGame(
  finishedGame: OnlineGame,
  profile: PlayerProfile
): Promise<string> {
  const myColor: Color = finishedGame.whiteUid === profile.uid ? 'w' : 'b';
  const nextSide: Color = myColor === 'w' ? 'b' : 'w';
  const newGameId = await createOnlineGame(profile, {
    side: nextSide,
    timeControl: finishedGame.timeControl,
    isPublic: false,
    rated: finishedGame.rated,
    variantRules: decodeVariantRules(finishedGame.variantCode),
  });

  if (!finishedGame.rematchGameId) {
    const path = `games/${finishedGame.id}`;
    try {
      await updateDoc(doc(db, 'games', finishedGame.id), {
        rematchGameId: newGameId,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
  return newGameId;
}

export async function settlePlayerRating(
  profile: PlayerProfile,
  game: OnlineGame
): Promise<PlayerProfile> {
  if (game.status !== 'finished' || profile.lastSettledGameId === game.id) {
    return profile;
  }
  const amWhite = game.whiteUid === profile.uid;
  const amBlack = game.blackUid === profile.uid;
  if (!amWhite && !amBlack) return profile;

  const myColor: Color = amWhite ? 'w' : 'b';
  const oppRating = amWhite ? game.blackRating || 1200 : game.whiteRating || 1200;

  let result: 1 | 0.5 | 0 = 0.5;
  if (game.winner === myColor) result = 1;
  else if (game.winner && game.winner !== myColor) result = 0;

  const delta = game.rated ? computeEloDelta(profile.rating, oppRating, result) : 0;
  const nextRating = Math.max(100, Math.min(3500, profile.rating + delta));
  const won = result === 1;
  const lost = result === 0;
  const drew = result === 0.5;
  const bounceWin = won && game.endReason === 'bounce_king_capture';

  const patch = {
    rating: nextRating,
    wins: profile.wins + (won ? 1 : 0),
    losses: profile.losses + (lost ? 1 : 0),
    draws: profile.draws + (drew ? 1 : 0),
    bounceWins: profile.bounceWins + (bounceWin ? 1 : 0),
    gamesPlayed: profile.gamesPlayed + 1,
    lastSettledGameId: game.id,
    updatedAt: serverTimestamp(),
  };

  const path = `profiles/${profile.uid}`;
  try {
    await updateDoc(doc(db, 'profiles', profile.uid), patch);
    return {
      ...profile,
      rating: patch.rating,
      wins: patch.wins,
      losses: patch.losses,
      draws: patch.draws,
      bounceWins: patch.bounceWins,
      gamesPlayed: patch.gamesPlayed,
      lastSettledGameId: patch.lastSettledGameId,
    };
  } catch (error) {
    // Graceful skip if already settled concurrently
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) {
      console.warn('Rating settlement skipped:', msg);
      return profile;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendChatMessage(
  gameId: string,
  profile: PlayerProfile,
  text: string
): Promise<void> {
  const cleaned = text.trim().slice(0, 240);
  if (!cleaned) return;
  const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `games/${gameId}/messages/${msgId}`;
  try {
    await setDoc(doc(db, 'games', gameId, 'messages', msgId), {
      authorUid: profile.uid,
      authorName: profile.displayName.slice(0, 40),
      text: cleaned,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeGame(
  gameId: string,
  onData: (game: OnlineGame | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `games/${gameId}`;
  return onSnapshot(
    doc(db, 'games', gameId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as OnlineGame) : null);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, path);
    }
  );
}

export function subscribeMoves(
  gameId: string,
  onData: (moves: OnlineMoveRecord[]) => void
): Unsubscribe {
  const path = `games/${gameId}/moves`;
  const q = query(collection(db, path), orderBy('ply', 'asc'), limit(400));
  return onSnapshot(
    q,
    (snap) => {
      const list: OnlineMoveRecord[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OnlineMoveRecord, 'id'>),
      }));
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeMessages(
  gameId: string,
  onData: (messages: OnlineChatMessage[]) => void
): Unsubscribe {
  const path = `games/${gameId}/messages`;
  const q = query(collection(db, path), orderBy('createdAt', 'asc'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const list: OnlineChatMessage[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<OnlineChatMessage, 'id'>),
      }));
      onData(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export function subscribeOpenLobbyGames(
  onData: (games: OnlineGame[]) => void
): Unsubscribe {
  const path = 'games';
  const q = query(
    collection(db, path),
    where('isPublic', '==', true),
    where('status', '==', 'waiting'),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => d.data() as OnlineGame);
      items.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      onData(items);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  );
}

export async function fetchMyGames(uid: string): Promise<OnlineGame[]> {
  const path = 'games';
  try {
    const [asWhite, asBlack] = await Promise.all([
      getDocs(query(collection(db, path), where('whiteUid', '==', uid), limit(20))),
      getDocs(query(collection(db, path), where('blackUid', '==', uid), limit(20))),
    ]);
    const map = new Map<string, OnlineGame>();
    asWhite.docs.forEach((d) => map.set(d.id, d.data() as OnlineGame));
    asBlack.docs.forEach((d) => map.set(d.id, d.data() as OnlineGame));
    const list = Array.from(map.values());
    list.sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
    return list.slice(0, 20);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchLeaderboard(): Promise<PlayerProfile[]> {
  const path = 'profiles';
  try {
    const q = query(
      collection(db, path),
      where('rating', '>=', 100),
      where('rating', '<=', 3500),
      orderBy('rating', 'desc'),
      limit(25)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PlayerProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
