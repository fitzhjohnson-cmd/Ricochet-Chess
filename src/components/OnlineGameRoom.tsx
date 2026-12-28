import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Copy,
  CornerRightUp,
  Flag,
  Handshake,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  OnlineChatMessage,
  OnlineGame,
  OnlineMoveRecord,
  PlayerProfile,
  TIME_CONTROLS,
  abortOnlineGame,
  acceptDrawOffer,
  claimTimeout,
  createRematchGame,
  joinOnlineGame,
  offerOrClearDraw,
  onlineGameToPosition,
  resignOnlineGame,
  sendChatMessage,
  settlePlayerRating,
  submitOnlineMove,
  subscribeGame,
  subscribeMessages,
  subscribeMoves,
} from '../firebase/onlineService';
import {
  applyMove,
  areBouncesEnabled,
  getKingThreats,
  getLegalMovesForSquare,
  getMaterialAdvantage,
  sameSquare,
} from '../game/engine';
import {
  decodeVariantRules,
  formatRulesSummary,
  isClassicRules,
} from '../game/rules';
import {
  playBounceSound,
  playCaptureSound,
  playMoveSound,
  playVictorySound,
} from '../game/sound';
import { Color, Move, Piece, PieceType, Square } from '../game/types';
import { ChessBoard } from './ChessBoard';
import { ChessPiece } from './ChessPieces';
import { PlayerAvatar, formatClockMs } from './OnlineViews';
import { PromotionModal } from './PromotionModal';

interface OnlineGameRoomProps {
  gameId: string;
  profile: PlayerProfile | null;
  muted: boolean;
  showAllBounces: boolean;
  onToggleMute: () => void;
  onToggleBounces: () => void;
  onOpenRules: () => void;
  onSignIn: () => void;
  onProfileUpdated: (p: PlayerProfile) => void;
  onNavigateGame: (id: string) => void;
  onExitToLobby: () => void;
}

const PIECE_SORT: Record<PieceType, number> = { q: 5, r: 4, b: 3, n: 2, p: 1, k: 0 };

function formatRoomError(prefix: string, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as {
      error?: string;
      operationType?: string;
      path?: string;
      authInfo?: { emailVerified?: boolean | null };
    };
    if (parsed && parsed.error) {
      if (parsed.authInfo?.emailVerified === false) {
        return `${prefix}: please sign in with a verified Google email account.`;
      }
      return `${prefix}: ${parsed.error} (${parsed.operationType ?? 'write'} ${parsed.path ?? ''})`;
    }
  } catch {
    // not JSON
  }
  return `${prefix}: ${raw}`;
}

function CapturedStrip({ pieces, adv }: { pieces: Piece[]; adv: number }) {
  const sorted = useMemo(
    () => [...pieces].sort((a, b) => PIECE_SORT[b.type] - PIECE_SORT[a.type]),
    [pieces]
  );
  return (
    <div className="flex items-center gap-1.5 min-h-[20px]">
      <div className="flex flex-wrap items-center gap-0.5">
        {sorted.map((p, i) => (
          <span key={`${p.color}-${p.type}-${i}`} className="w-4 h-4 inline-flex">
            <ChessPiece type={p.type} color={p.color} />
          </span>
        ))}
      </div>
      {adv > 0 && (
        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
          +{Number.isInteger(adv) ? adv : adv.toFixed(1)}
        </span>
      )}
    </div>
  );
}

export const OnlineGameRoom: React.FC<OnlineGameRoomProps> = ({
  gameId,
  profile,
  muted,
  showAllBounces,
  onToggleMute,
  onToggleBounces,
  onOpenRules: _onOpenRules,
  onSignIn,
  onProfileUpdated,
  onNavigateGame,
  onExitToLobby,
}) => {
  const [game, setGame] = useState<OnlineGame | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [moves, setMoves] = useState<OnlineMoveRecord[]>([]);
  const [messages, setMessages] = useState<OnlineChatMessage[]>([]);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    moves: Move[];
    color: Color;
  } | null>(null);
  const [flippedOverride, setFlippedOverride] = useState<boolean | null>(null);
  const [animationKey, setAnimationKey] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [panelTab, setPanelTab] = useState<'moves' | 'chat'>('moves');
  const [chatText, setChatText] = useState('');
  const [confirmResign, setConfirmResign] = useState(false);
  const [submittingMove, setSubmittingMove] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const lastPlyRef = useRef<number>(-1);
  const settledRef = useRef<string>('');
  const timeoutClaimedRef = useRef<boolean>(false);
  const movesEndRef = useRef<HTMLDivElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const autoJoinedRef = useRef<string>('');

  // Reset per-game refs on gameId change
  useEffect(() => {
    setGame(null);
    setMoves([]);
    setMessages([]);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setFlippedOverride(null);
    setConfirmResign(false);
    setErrorMsg(null);
    setLoading(true);
    setNotFound(false);
    lastPlyRef.current = -1;
    timeoutClaimedRef.current = false;
  }, [gameId]);

  // Subscribe to game doc
  useEffect(() => {
    if (!profile) {
      setLoading(false);
      return;
    }
    const unsub = subscribeGame(
      gameId,
      (g) => {
        setLoading(false);
        if (!g) {
          setNotFound(true);
          setGame(null);
          return;
        }
        setNotFound(false);
        // Play sound & trigger animation when a new ply arrives from server
        if (lastPlyRef.current !== -1 && g.plyCount > lastPlyRef.current) {
          setAnimationKey((k) => k + 1);
          const lm = g.hasLastMove && 'isKingCapture' in g.lastMove ? g.lastMove : null;
          if (g.status === 'finished' && g.winner) {
            if (lm?.bounceSquare) playBounceSound(muted, true);
            else playCaptureSound(muted);
            playVictorySound(muted, Boolean(lm?.bounceSquare));
          } else if (lm?.bounceSquare) {
            playBounceSound(muted, Boolean(lm.captured));
          } else if (lm?.captured) {
            playCaptureSound(muted);
          } else {
            playMoveSound(muted);
          }
          setSelectedSquare(null);
        }
        lastPlyRef.current = g.plyCount;
        setGame(g);
      },
      (err) => {
        setLoading(false);
        setErrorMsg(err.message);
      }
    );
    return unsub;
  }, [gameId, profile?.uid, muted]);

  // Auto-join waiting room when a second player opens the invite link
  useEffect(() => {
    if (!profile || !game || game.status !== 'waiting') return;
    if (game.creatorUid === profile.uid) return;
    if (autoJoinedRef.current === game.id) return;
    autoJoinedRef.current = game.id;
    void joinOnlineGame(game.id, profile).catch((err) => {
      autoJoinedRef.current = '';
      setErrorMsg(formatRoomError('Join failed', err));
    });
  }, [profile, game]);

  const amWhite = Boolean(profile && game && game.whiteUid === profile.uid);
  const amBlack = Boolean(profile && game && game.blackUid === profile.uid);
  const isParticipant = amWhite || amBlack;
  const myColor: Color | null = amWhite ? 'w' : amBlack ? 'b' : null;
  const flipped = flippedOverride ?? amBlack;

  // Subscribe to moves (participants + public games)
  useEffect(() => {
    if (!profile || !game) return;
    if (!isParticipant && !game.isPublic) return;
    return subscribeMoves(gameId, setMoves);
  }, [gameId, profile?.uid, game?.id, isParticipant, game?.isPublic]);

  // Subscribe to match chat (participants only)
  useEffect(() => {
    if (!profile || !isParticipant) return;
    return subscribeMessages(gameId, setMessages);
  }, [gameId, profile?.uid, isParticipant]);

  // Local clock tick (zero Firestore writes per tick!)
  useEffect(() => {
    if (!game || game.status !== 'active' || game.baseTimeMs === 0) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [game?.status, game?.baseTimeMs, game?.turn]);

  // Auto-settle Elo rating once when game finishes
  useEffect(() => {
    if (!profile || !game || game.status !== 'finished' || !isParticipant) return;
    if (profile.lastSettledGameId === game.id || settledRef.current === game.id) return;
    settledRef.current = game.id;
    void settlePlayerRating(profile, game).then((updated) => {
      onProfileUpdated(updated);
    });
  }, [profile, game, isParticipant, onProfileUpdated]);

  // Auto-scroll moves & chat
  useEffect(() => {
    movesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [moves.length]);
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const position = useMemo(() => (game ? onlineGameToPosition(game) : null), [game]);

  const legalMovesForSelected = useMemo(() => {
    if (!selectedSquare || !position || !game || game.status !== 'active') return [];
    if (!myColor || position.turn !== myColor) return [];
    return getLegalMovesForSquare(position, selectedSquare);
  }, [selectedSquare, position, game, myColor]);

  const kingThreatMoves = useMemo(() => {
    if (!position || !game || game.status !== 'active') return [];
    return getKingThreats(position, position.turn);
  }, [position, game]);

  const materialAdv = useMemo(() => (position ? getMaterialAdvantage(position) : 0), [position]);

  // Compute live remaining clocks
  const { whiteDisplayMs, blackDisplayMs } = useMemo(() => {
    if (!game) return { whiteDisplayMs: 0, blackDisplayMs: 0 };
    if (game.status !== 'active' || game.baseTimeMs === 0 || !game.turnStartedAt) {
      return { whiteDisplayMs: game.whiteTimeMs, blackDisplayMs: game.blackTimeMs };
    }
    const elapsed = Math.max(0, nowMs - game.turnStartedAt.toMillis());
    if (game.turn === 'w') {
      return {
        whiteDisplayMs: Math.max(0, game.whiteTimeMs - elapsed),
        blackDisplayMs: game.blackTimeMs,
      };
    }
    return {
      whiteDisplayMs: game.whiteTimeMs,
      blackDisplayMs: Math.max(0, game.blackTimeMs - elapsed),
    };
  }, [game, nowMs]);

  // Auto-claim timeout when active clock hits 0 (server verifies with request.time)
  useEffect(() => {
    if (!game || !isParticipant || game.status !== 'active' || game.baseTimeMs === 0) return;
    if (timeoutClaimedRef.current) return;
    if (game.turn === 'w' && whiteDisplayMs === 0) {
      timeoutClaimedRef.current = true;
      window.setTimeout(() => {
        void claimTimeout(game, 'w').catch(() => {
          timeoutClaimedRef.current = false;
        });
      }, 450);
    } else if (game.turn === 'b' && blackDisplayMs === 0) {
      timeoutClaimedRef.current = true;
      window.setTimeout(() => {
        void claimTimeout(game, 'b').catch(() => {
          timeoutClaimedRef.current = false;
        });
      }, 450);
    }
  }, [game, isParticipant, whiteDisplayMs, blackDisplayMs]);

  const handleMove = useCallback(
    async (move: Move) => {
      if (!game || !position || !profile || !myColor || submittingMove) return;
      setSubmittingMove(true);
      setErrorMsg(null);
      setPendingPromotion(null);
      setSelectedSquare(null);
      try {
        const nextPos = applyMove(position, move);
        const elapsed =
          game.baseTimeMs > 0 && game.turnStartedAt
            ? Math.max(0, Date.now() - game.turnStartedAt.toMillis())
            : 0;
        const nextW =
          game.baseTimeMs === 0
            ? 0
            : game.turn === 'w'
            ? Math.max(0, game.whiteTimeMs - elapsed) + game.incrementMs
            : game.whiteTimeMs;
        const nextB =
          game.baseTimeMs === 0
            ? 0
            : game.turn === 'b'
            ? Math.max(0, game.blackTimeMs - elapsed) + game.incrementMs
            : game.blackTimeMs;
        await submitOnlineMove(game, profile.uid, move, nextPos, nextW, nextB);
      } catch (err) {
        const seat = myColor === 'w' ? 'white' : myColor === 'b' ? 'black' : 'none';
        const stateInfo = `seat=${seat} status=${game.status} turn=${game.turn} ply=${game.plyCount} fmn=${game.fullMoveNumber}`;
        setErrorMsg(`${formatRoomError('Move failed', err)} [${stateInfo}]`);
      } finally {
        setSubmittingMove(false);
      }
    },
    [game, position, profile, myColor, submittingMove]
  );

  const handleSquareClick = useCallback(
    (sq: Square) => {
      if (!game || !position || game.status !== 'active' || !myColor || submittingMove) return;
      if (position.turn !== myColor || pendingPromotion) return;

      const clicked = position.board[sq.row][sq.col];
      if (selectedSquare) {
        if (sameSquare(selectedSquare, sq)) {
          setSelectedSquare(null);
          return;
        }
        const matching = legalMovesForSelected.filter((m) => sameSquare(m.to, sq));
        if (matching.length > 0) {
          if (matching.some((m) => Boolean(m.promotion))) {
            setPendingPromotion({ moves: matching, color: myColor });
            return;
          }
          void handleMove(matching[0]);
          return;
        }
      }

      if (clicked && clicked.color === myColor) {
        setSelectedSquare(sq);
      } else {
        setSelectedSquare(null);
      }
    },
    [game, position, myColor, submittingMove, pendingPromotion, selectedSquare, legalMovesForSelected, handleMove]
  );

  const copyInviteLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?game=${gameId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isParticipant || !chatText.trim()) return;
    const text = chatText;
    setChatText('');
    try {
      await sendChatMessage(gameId, profile, text);
    } catch (err) {
      setErrorMsg(formatRoomError('Message failed', err));
    }
  };

  const handleRematch = async () => {
    if (!game || !profile) return;
    if (game.rematchGameId) {
      onNavigateGame(game.rematchGameId);
      return;
    }
    try {
      const nextId = await createRematchGame(game, profile);
      onNavigateGame(nextId);
    } catch (err) {
      setErrorMsg(formatRoomError('Rematch failed', err));
    }
  };

  const moveRows = useMemo(() => {
    const rows: { num: number; white?: OnlineMoveRecord; black?: OnlineMoveRecord }[] = [];
    for (const m of moves) {
      if (m.turn === 'w') {
        rows.push({ num: m.fullMoveNumber, white: m });
      } else {
        const last = rows[rows.length - 1];
        if (last && last.num === m.fullMoveNumber) last.black = m;
        else rows.push({ num: m.fullMoveNumber, black: m });
      }
    }
    return rows;
  }, [moves]);

  if (!profile) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center animate-settle-in">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Join Match {gameId}
        </h1>
        <p className="mt-2 text-sm text-ink-muted">
          Sign in with Google to join or spectate this live online Ricochet Chess match.
        </p>
        <button
          type="button"
          onClick={onSignIn}
          className="mt-6 px-6 py-2.5 rounded-lg bg-brass text-[#14161A] text-sm font-semibold hover:bg-brass-soft transition-colors"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-lg mx-auto py-20 text-center text-sm text-ink-muted">
        Connecting to game {gameId}...
      </div>
    );
  }

  if (notFound || !game || !position) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center animate-settle-in">
        <h1 className="font-display text-2xl font-semibold text-ink">Game not found</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Room code <span className="font-mono text-ink">{gameId}</span> does not exist.
        </p>
        <button
          type="button"
          onClick={onExitToLobby}
          className="mt-5 px-5 py-2 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors"
        >
          Back to Lobby
        </button>
      </div>
    );
  }

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';
  const bouncesActive = areBouncesEnabled(game.fullMoveNumber);
  const drawOfferedByOpponent =
    game.status === 'active' &&
    myColor &&
    game.drawOfferBy &&
    game.drawOfferBy !== myColor;
  const drawOfferedByMe =
    game.status === 'active' && myColor && game.drawOfferBy === myColor;

  const renderPlayerBar = (color: Color) => {
    const isWhite = color === 'w';
    const name = (isWhite ? game.whiteName : game.blackName) || 'Waiting for opponent...';
    const rating = isWhite ? game.whiteRating : game.blackRating;
    const photo = isWhite ? game.whitePhoto : game.blackPhoto;
    const ms = isWhite ? whiteDisplayMs : blackDisplayMs;
    const isTurn = game.status === 'active' && game.turn === color;
    const lowTime = game.baseTimeMs > 0 && ms < 20_000;
    const captured = isWhite ? position.capturedByWhite : position.capturedByBlack;
    const adv = isWhite ? Math.max(0, materialAdv) : Math.max(0, -materialAdv);

    return (
      <div className="max-w-[min(78vh,660px)] w-full mx-auto flex items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-2.5 min-w-0">
          <PlayerAvatar name={name} photoURL={photo} />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full border shrink-0 ${
                  isWhite
                    ? 'bg-[#FAF6EE] border-[#242830]'
                    : 'bg-[#1E222A] border-[#9BA3B0]/60'
                }`}
              />
              <span className="text-sm font-medium text-ink truncate">{name}</span>
              {rating > 0 && (
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {rating}
                </span>
              )}
            </div>
            <CapturedStrip pieces={captured} adv={adv} />
          </div>
        </div>

        {game.baseTimeMs > 0 && (
          <div
            className={`px-3 py-1.5 rounded-md font-mono text-sm font-semibold tabular-nums border shrink-0 ${
              isTurn
                ? lowTime
                  ? 'bg-danger/20 border-danger/60 text-[#F29A8E]'
                  : 'bg-surface-elevated border-brass/50 text-ink'
                : 'bg-surface border-line text-ink-muted'
            }`}
          >
            {formatClockMs(ms)}
          </div>
        )}
      </div>
    );
  };

  const endSummary = (() => {
    if (game.status !== 'finished') return '';
    const winnerText =
      game.winner === 'w'
        ? `${game.whiteName} won`
        : game.winner === 'b'
        ? `${game.blackName} won`
        : 'Draw';
    switch (game.endReason) {
      case 'bounce_king_capture':
        return `${winnerText} by bishop bounce King capture`;
      case 'king_capture':
        return `${winnerText} by King capture`;
      case 'resignation':
        return `${winnerText} by resignation`;
      case 'timeout':
        return `${winnerText} on time`;
      case 'draw_agreement':
        return 'Draw by agreement';
      case 'stalemate':
        return 'Draw — no legal moves';
      default:
        return winnerText;
    }
  })();

  return (
    <div className="w-full grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_376px] xl:grid-cols-[minmax(0,1fr)_400px] gap-6 lg:gap-8 items-start">
      {/* Board & Clocks Column */}
      <section className="w-full flex flex-col gap-2.5">
        {renderPlayerBar(topColor)}
        <ChessBoard
          position={position}
          flipped={flipped}
          interactive={Boolean(isParticipant && game.status === 'active' && position.turn === myColor && !submittingMove)}
          selectedSquare={selectedSquare}
          legalMovesForSelected={legalMovesForSelected}
          showAllBounces={showAllBounces}
          kingThreatMoves={kingThreatMoves}
          animationKey={animationKey}
          onSquareClick={handleSquareClick}
        />
        {renderPlayerBar(bottomColor)}
      </section>

      {/* Right Rail: Live Game Panel */}
      <aside className="w-full">
        <div className="rounded-xl border border-line bg-surface flex flex-col max-h-[min(80vh,690px)] overflow-hidden animate-settle-in">
          {/* Header status */}
          <div className="p-4 border-b border-line">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-xs text-ink-muted tabular-nums">
                Room {game.id} · {TIME_CONTROLS[game.timeControl].label} ·{' '}
                {game.rated ? 'Rated' : 'Casual'}
                {!isClassicRules(decodeVariantRules(game.variantCode)) && (
                  <>
                    {' · '}
                    <span className="text-brass-soft">
                      {formatRulesSummary(decodeVariantRules(game.variantCode))}
                    </span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={copyInviteLink}
                className="inline-flex items-center gap-1 text-xs text-brass hover:text-brass-soft transition-colors whitespace-nowrap"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? 'Copied' : 'Invite'}
              </button>
            </div>

            <div className="mt-2 flex items-baseline justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-ink">
                {game.status === 'waiting'
                  ? 'Waiting for opponent...'
                  : game.status === 'aborted'
                  ? 'Game aborted'
                  : game.status === 'finished'
                  ? game.winner === ''
                    ? 'Draw'
                    : game.winner === myColor
                    ? 'You won'
                    : isParticipant
                    ? 'You lost'
                    : `${game.winner === 'w' ? 'White' : 'Black'} won`
                  : position.turn === myColor
                  ? 'Your turn'
                  : `${position.turn === 'w' ? 'White' : 'Black'} to move`}
              </h2>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                Move {game.fullMoveNumber}
              </span>
            </div>

            <p className="mt-1 text-xs text-ink-muted">
              {game.status === 'finished'
                ? endSummary
                : bouncesActive
                ? `${position.rules.maxBounces === 2 ? '2× bishop bounces active' : 'Bishop edge bounces active'} · ${position.rules.bankShotOnly ? 'Bank-shot King capture' : 'Capture King to win'}`
                : 'No bounces on Move 1 · Unlocks Move 2'}
            </p>

            {kingThreatMoves.length > 0 && game.status === 'active' && (
              <p className="mt-2 text-xs font-medium text-[#E87A6C]">
                King is under {kingThreatMoves.some((m) => m.bounceSquare) ? 'bounce ' : ''}attack
                {' — '}no check restriction applies.
              </p>
            )}

            {errorMsg && (
              <p className="mt-2 text-xs text-[#E87A6C] break-words">{errorMsg}</p>
            )}

            {/* Waiting controls */}
            {game.status === 'waiting' && (
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyInviteLink}
                  className="flex-1 py-2 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}
                </button>
                {game.creatorUid === profile.uid && (
                  <button
                    type="button"
                    onClick={() =>
                      void abortOnlineGame(game.id).catch((err) =>
                        setErrorMsg(formatRoomError('Cancel failed', err))
                      )
                    }
                    className="px-3 py-2 rounded-lg border border-line text-xs text-ink-muted hover:text-ink transition-colors"
                  >
                    Cancel
                  </button>
                )}
              </div>
            )}

            {/* Draw offer prompt */}
            {drawOfferedByOpponent && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-brass/40 bg-brass/10 px-3 py-2">
                <span className="text-xs text-ink">Opponent offered a draw</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void acceptDrawOffer(game.id).catch((err) =>
                        setErrorMsg(formatRoomError('Draw failed', err))
                      )
                    }
                    className="px-2.5 py-1 rounded bg-brass text-[#14161A] text-xs font-semibold"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void offerOrClearDraw(game.id, '').catch((err) =>
                        setErrorMsg(formatRoomError('Decline failed', err))
                      )
                    }
                    className="px-2 py-1 rounded border border-line text-xs text-ink-muted hover:text-ink"
                  >
                    Decline
                  </button>
                </div>
              </div>
            )}

            {/* Post-game rematch action */}
            {game.status === 'finished' && isParticipant && (
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRematch()}
                  className="flex-1 py-2 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors inline-flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {game.rematchGameId ? 'Join Rematch' : 'Rematch'}
                </button>
                <button
                  type="button"
                  onClick={onExitToLobby}
                  className="px-3 py-2 rounded-lg border border-line text-xs text-ink-muted hover:text-ink transition-colors"
                >
                  Lobby
                </button>
              </div>
            )}
          </div>

          {/* Moves | Chat Tabs */}
          {isParticipant && (
            <div className="grid grid-cols-2 border-b border-line text-xs font-medium">
              <button
                type="button"
                onClick={() => setPanelTab('moves')}
                className={`py-2.5 transition-colors border-b-2 ${
                  panelTab === 'moves'
                    ? 'border-brass text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                Moves ({moves.length})
              </button>
              <button
                type="button"
                onClick={() => setPanelTab('chat')}
                className={`py-2.5 transition-colors border-b-2 ${
                  panelTab === 'chat'
                    ? 'border-brass text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                Chat ({messages.length})
              </button>
            </div>
          )}

          {/* Body */}
          {panelTab === 'moves' || !isParticipant ? (
            <div className="flex-1 overflow-y-auto move-scroll px-4 py-3 min-h-[200px]">
              {moveRows.length === 0 ? (
                <p className="py-10 text-center text-xs text-ink-muted">
                  Moves will sync here in real time.
                </p>
              ) : (
                <table className="w-full text-xs font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="text-left text-ink-muted/70 border-b border-line">
                      <th className="py-1.5 pr-2 font-normal w-10">#</th>
                      <th className="py-1.5 pr-2 font-normal">White</th>
                      <th className="py-1.5 font-normal">Black</th>
                    </tr>
                  </thead>
                  <tbody>
                    {moveRows.map((row) => (
                      <tr key={row.num} className="border-b border-line/40 last:border-b-0">
                        <td className="py-2 pr-2 text-ink-muted">{row.num}.</td>
                        <td className="py-2 pr-2 text-ink">
                          {row.white && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className={row.white.isKingCapture ? 'text-brass-soft font-semibold' : ''}>
                                {row.white.notation}
                              </span>
                              {row.white.bounceSquare && (
                                <span className="text-[10px] text-brass">
                                  via {row.white.bounceSquare}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-ink">
                          {row.black && (
                            <span className="inline-flex items-center gap-1.5">
                              <span className={row.black.isKingCapture ? 'text-brass-soft font-semibold' : ''}>
                                {row.black.notation}
                              </span>
                              {row.black.bounceSquare && (
                                <span className="text-[10px] text-brass">
                                  via {row.black.bounceSquare}
                                </span>
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div ref={movesEndRef} />
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-[200px] overflow-hidden">
              <div className="flex-1 overflow-y-auto move-scroll px-4 py-3 space-y-2.5">
                {messages.length === 0 ? (
                  <p className="py-8 text-center text-xs text-ink-muted">
                    Say hello or good game to your opponent.
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMe = m.authorUid === profile.uid;
                    return (
                      <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        <span className="text-[10px] text-ink-muted mb-0.5">{m.authorName}</span>
                        <div
                          className={`max-w-[85%] rounded-lg px-3 py-1.5 text-xs break-words ${
                            isMe
                              ? 'bg-brass/20 text-ink border border-brass/30'
                              : 'bg-surface-elevated text-ink border border-line'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleSendChat} className="p-2.5 border-t border-line flex items-center gap-2">
                <input
                  type="text"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  maxLength={240}
                  placeholder="Write a message..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-line bg-canvas text-xs text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-brass"
                />
                <button
                  type="submit"
                  disabled={!chatText.trim()}
                  aria-label="Send message"
                  className="p-2 rounded-lg bg-brass text-[#14161A] disabled:opacity-35 hover:bg-brass-soft transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* Action Toolbar */}
          <div className="p-2.5 border-t border-line bg-canvas/50 grid grid-cols-5 gap-1">
            <button
              type="button"
              disabled={!isParticipant || game.status !== 'active'}
              onClick={() => {
                if (!myColor) return;
                void offerOrClearDraw(game.id, drawOfferedByMe ? '' : myColor).catch((err) =>
                  setErrorMsg(formatRoomError('Draw offer failed', err))
                );
              }}
              className={`flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium transition-colors disabled:opacity-35 ${
                drawOfferedByMe
                  ? 'text-brass bg-brass/12'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated'
              }`}
            >
              <Handshake className="h-4 w-4" />
              <span>{drawOfferedByMe ? 'Cancel' : 'Draw'}</span>
            </button>

            {confirmResign && isParticipant && game.status === 'active' ? (
              <button
                type="button"
                onClick={() => {
                  if (!myColor) return;
                  setConfirmResign(false);
                  void resignOnlineGame(game.id, myColor).catch((err) =>
                    setErrorMsg(formatRoomError('Resign failed', err))
                  );
                }}
                className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-semibold text-[#F29A8E] bg-danger/20"
              >
                <X className="h-4 w-4" />
                <span>Confirm</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!isParticipant || game.status !== 'active'}
                onClick={() => setConfirmResign(true)}
                className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated disabled:opacity-35 transition-colors"
              >
                <Flag className="h-4 w-4" />
                <span>Resign</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setFlippedOverride((f) => !(f ?? amBlack))}
              className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors"
            >
              <ArrowLeftRight className="h-4 w-4" />
              <span>Flip</span>
            </button>

            <button
              type="button"
              onClick={onToggleBounces}
              className={`flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium transition-colors ${
                showAllBounces
                  ? 'text-brass bg-brass/12'
                  : 'text-ink-muted hover:text-ink hover:bg-surface-elevated'
              }`}
            >
              <CornerRightUp className="h-4 w-4" />
              <span>Rays</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              title="Sound"
              className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors"
            >
              {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              <span>{muted ? 'Muted' : 'Sound'}</span>
            </button>
          </div>
        </div>
      </aside>

      {pendingPromotion && (
        <PromotionModal
          color={pendingPromotion.color}
          onSelect={(pieceType) => {
            const chosen = pendingPromotion.moves.find((m) => m.promotion === pieceType);
            if (chosen) void handleMove(chosen);
          }}
          onCancel={() => setPendingPromotion(null)}
        />
      )}
    </div>
  );
};
