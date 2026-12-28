import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  CornerRightUp,
  LogOut,
  RotateCcw,
  Undo2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from './firebase/config';
import {
  PlayerProfile,
  TIME_CONTROLS,
  TimeControlKey,
  createOnlineGame,
  ensureProfile,
} from './firebase/onlineService';
import { chooseAIMove } from './game/ai';
import {
  applyMove,
  areBouncesEnabled,
  createInitialPosition,
  formatMoveNotation,
  getKingThreats,
  getLegalMovesForSquare,
  getMaterialAdvantage,
  sameSquare,
} from './game/engine';
import {
  playBounceSound,
  playCaptureSound,
  playMoveSound,
  playVictorySound,
} from './game/sound';
import {
  loadPreferences,
  loadStats,
  savePreferences,
  saveStats,
} from './game/storage';
import {
  AIDifficulty,
  Color,
  GameMode,
  GamePhase,
  GamePosition,
  GameStats,
  HistoryEntry,
  Move,
  Piece,
  PieceType,
  Preferences,
  Square,
} from './game/types';
import { BounceDiagram } from './components/BounceDiagram';
import { ChessBoard } from './components/ChessBoard';
import { ChessPiece } from './components/ChessPieces';
import { OnlineGameRoom } from './components/OnlineGameRoom';
import { LeaderboardView, LobbyView, PlayerAvatar } from './components/OnlineViews';
import { PromotionModal } from './components/PromotionModal';
import { RulesModal } from './components/RulesModal';
import { VariantPicker } from './components/VariantPicker';
import { VictoryOverlay } from './components/VictoryOverlay';
import { formatRulesSummary, isClassicRules } from './game/rules';

type AppRoute = 'play' | 'lobby' | 'leaderboard' | 'online_game';
type SetupMode = 'online' | 'ai' | 'pvp';

const PIECE_SORT_ORDER: Record<PieceType, number> = {
  q: 5,
  r: 4,
  b: 3,
  n: 2,
  p: 1,
  k: 0,
};

function sortCaptured(pieces: Piece[]): Piece[] {
  return [...pieces].sort((a, b) => PIECE_SORT_ORDER[b.type] - PIECE_SORT_ORDER[a.type]);
}

function CapturedRow({ pieces, advantage }: { pieces: Piece[]; advantage: number }) {
  const sorted = useMemo(() => sortCaptured(pieces), [pieces]);
  return (
    <div className="flex items-center justify-between gap-2 min-h-[26px]">
      <div className="flex flex-wrap items-center gap-0.5 min-h-[22px]">
        {sorted.length === 0 ? (
          <span className="text-xs text-ink-muted/60">No captures</span>
        ) : (
          sorted.map((p, idx) => (
            <span
              key={`${p.color}-${p.type}-${idx}`}
              className="w-5 h-5 inline-flex items-center justify-center"
            >
              <ChessPiece type={p.type} color={p.color} />
            </span>
          ))
        )}
      </div>
      {advantage > 0 && (
        <span className="font-mono text-xs font-medium text-ink-muted tabular-nums shrink-0">
          +{Number.isInteger(advantage) ? advantage : advantage.toFixed(1)}
        </span>
      )}
    </div>
  );
}

function readGameIdFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('game')?.trim().toUpperCase();
    if (raw && /^[A-Z0-9_-]{4,20}$/.test(raw)) return raw;
  } catch {
    // ignore
  }
  return null;
}

function setGameIdInUrl(gameId: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (gameId) url.searchParams.set('game', gameId);
    else url.searchParams.delete('game');
    window.history.replaceState({}, '', url.toString());
  } catch {
    // ignore
  }
}

export default function App() {
  const [prefs, setPrefs] = useState<Preferences>(() => loadPreferences());
  const [stats, setStats] = useState<GameStats>(() => loadStats());
  const [route, setRoute] = useState<AppRoute>(() =>
    readGameIdFromUrl() ? 'online_game' : 'play'
  );
  const [activeOnlineGameId, setActiveOnlineGameId] = useState<string | null>(() =>
    readGameIdFromUrl()
  );
  const [setupMode, setSetupMode] = useState<SetupMode>('online');

  // Online auth & creation options
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [timeControl, setTimeControl] = useState<TimeControlKey>('5+0');
  const [onlineSide, setOnlineSide] = useState<Color | 'random'>('random');
  const [onlinePublic, setOnlinePublic] = useState(true);
  const [onlineRated, setOnlineRated] = useState(true);
  const [creatingGame, setCreatingGame] = useState(false);
  const [joinCode, setJoinCode] = useState('');

  // Local game state
  const [phase, setPhase] = useState<GamePhase>('TITLE_MENU');
  const [position, setPosition] = useState<GamePosition>(() =>
    createInitialPosition(prefs.variantRules)
  );
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [humanColor, setHumanColor] = useState<Color>('w');
  const [flipped, setFlipped] = useState<boolean>(false);
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    moves: Move[];
    color: Color;
  } | null>(null);
  const [showRules, setShowRules] = useState<boolean>(false);
  const [animationKey, setAnimationKey] = useState<number>(0);
  const [aiThinking, setAiThinking] = useState<boolean>(false);
  const [showVictoryModal, setShowVictoryModal] = useState<boolean>(false);

  const aiTimerRef = useRef<number | null>(null);
  const moveListEndRef = useRef<HTMLDivElement | null>(null);
  const recordedGameRef = useRef<boolean>(false);

  // Firebase Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (user) {
        try {
          const p = await ensureProfile(user);
          setProfile(p);
          setAuthError(null);
        } catch (err) {
          console.error('Failed to sync player profile:', err);
          setAuthError('Could not load player profile.');
        }
      } else {
        setProfile(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const handleSignIn = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    try {
      await signOut(auth);
      setProfile(null);
      if (route === 'online_game') {
        setActiveOnlineGameId(null);
        setGameIdInUrl(null);
        setRoute('play');
      }
    } catch (err) {
      console.error('Sign-out failed:', err);
    }
  }, [route]);

  const openOnlineGame = useCallback((gameId: string) => {
    setActiveOnlineGameId(gameId);
    setGameIdInUrl(gameId);
    setRoute('online_game');
  }, []);

  const navigateRoute = useCallback((next: Exclude<AppRoute, 'online_game'>) => {
    setGameIdInUrl(null);
    setActiveOnlineGameId(null);
    setRoute(next);
  }, []);

  const handleCreateOnlineGame = useCallback(async () => {
    if (!profile) {
      await handleSignIn();
      return;
    }
    setCreatingGame(true);
    setAuthError(null);
    try {
      const gameId = await createOnlineGame(profile, {
        side: onlineSide,
        timeControl,
        isPublic: onlinePublic,
        rated: onlineRated,
        variantRules: prefs.variantRules,
      });
      openOnlineGame(gameId);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not create game.');
    } finally {
      setCreatingGame(false);
    }
  }, [
    profile,
    onlineSide,
    timeControl,
    onlinePublic,
    onlineRated,
    prefs.variantRules,
    handleSignIn,
    openOnlineGame,
  ]);

  // Persist local preferences & stats
  useEffect(() => {
    savePreferences(prefs);
  }, [prefs]);
  useEffect(() => {
    saveStats(stats);
  }, [stats]);

  const clearAITimer = useCallback(() => {
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    setAiThinking(false);
  }, []);

  useEffect(() => () => clearAITimer(), [clearAITimer]);

  useEffect(() => {
    moveListEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [history.length]);

  const legalMovesForSelected = useMemo(() => {
    if (!selectedSquare || phase !== 'PLAYING' || route !== 'play') return [];
    return getLegalMovesForSquare(position, selectedSquare);
  }, [selectedSquare, position, phase, route]);

  const kingThreatMoves = useMemo(() => {
    if (phase !== 'PLAYING' || route !== 'play' || position.winner || position.isDraw) return [];
    return getKingThreats(position, position.turn);
  }, [position, phase, route]);

  const materialAdv = useMemo(() => getMaterialAdvantage(position), [position]);
  const bouncesActive = areBouncesEnabled(position.fullMoveNumber);

  const isAITurn =
    route === 'play' &&
    phase === 'PLAYING' &&
    prefs.mode === 'ai' &&
    !position.winner &&
    !position.isDraw &&
    position.turn !== humanColor;

  const executeMove = useCallback(
    (move: Move) => {
      const stateBefore = position;
      const nextPos = applyMove(stateBefore, move);
      const { notation, bounceLabel } = formatMoveNotation(move);

      const entry: HistoryEntry = {
        move: nextPos.lastMove ?? move,
        notation,
        bounceLabel,
        turn: stateBefore.turn,
        fullMoveNumber: stateBefore.fullMoveNumber,
        stateBefore,
      };

      setPosition(nextPos);
      setHistory((prev) => [...prev, entry]);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setAnimationKey((k) => k + 1);

      if (nextPos.winner) {
        if (nextPos.lastMove?.bounceSquare) playBounceSound(prefs.muted, true);
        else playCaptureSound(prefs.muted);
        playVictorySound(prefs.muted, Boolean(nextPos.lastMove?.bounceSquare));
      } else if (nextPos.lastMove?.bounceSquare) {
        playBounceSound(prefs.muted, Boolean(nextPos.lastMove.captured));
      } else if (nextPos.lastMove?.captured) {
        playCaptureSound(prefs.muted);
      } else {
        playMoveSound(prefs.muted);
      }

      if (nextPos.winner || nextPos.isDraw) {
        setPhase('GAME_OVER');
        setShowVictoryModal(true);

        if (!recordedGameRef.current) {
          recordedGameRef.current = true;
          const totalFullMoves = Math.ceil((history.length + 1) / 2);
          const wasBounceWin = Boolean(nextPos.winningMove?.bounceSquare);
          setStats((prev) => {
            if (nextPos.isDraw) return { ...prev, draws: prev.draws + 1 };
            if (prefs.mode === 'ai') {
              const playerWon = nextPos.winner === humanColor;
              return {
                wins: prev.wins + (playerWon ? 1 : 0),
                losses: prev.losses + (playerWon ? 0 : 1),
                draws: prev.draws,
                bounceKingCaptures:
                  prev.bounceKingCaptures + (playerWon && wasBounceWin ? 1 : 0),
                fastestWinMoves: playerWon
                  ? prev.fastestWinMoves === null
                    ? totalFullMoves
                    : Math.min(prev.fastestWinMoves, totalFullMoves)
                  : prev.fastestWinMoves,
              };
            }
            return {
              ...prev,
              bounceKingCaptures: prev.bounceKingCaptures + (wasBounceWin ? 1 : 0),
            };
          });
        }
      }
    },
    [position, prefs.muted, prefs.mode, history.length, humanColor]
  );

  useEffect(() => {
    if (!isAITurn) {
      clearAITimer();
      return;
    }
    setAiThinking(true);
    const delayMs = position.fullMoveNumber === 1 ? 450 : 580;
    aiTimerRef.current = window.setTimeout(() => {
      aiTimerRef.current = null;
      const aiMove = chooseAIMove(position, prefs.difficulty);
      setAiThinking(false);
      if (aiMove) executeMove(aiMove);
    }, delayMs);
    return () => {
      clearAITimer();
    };
  }, [isAITurn, position, prefs.difficulty, executeMove, clearAITimer]);

  const startLocalGame = useCallback(
    (overrideMode?: GameMode) => {
      clearAITimer();
      recordedGameRef.current = false;
      const mode = overrideMode ?? prefs.mode;
      setPrefs((p) => ({ ...p, mode }));
      const chosenSide: Color =
        mode === 'ai'
          ? prefs.playerSide === 'random'
            ? Math.random() < 0.5
              ? 'w'
              : 'b'
            : prefs.playerSide
          : 'w';

      navigateRoute('play');
      setHumanColor(chosenSide);
      setFlipped(mode === 'ai' ? chosenSide === 'b' : false);
      setPosition(createInitialPosition(prefs.variantRules));
      setHistory([]);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setShowVictoryModal(false);
      setAnimationKey(0);
      setPhase('PLAYING');
    },
    [clearAITimer, prefs.mode, prefs.playerSide, prefs.variantRules, navigateRoute]
  );

  const returnToSetup = useCallback(() => {
    clearAITimer();
    setShowVictoryModal(false);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPhase('TITLE_MENU');
    navigateRoute('play');
  }, [clearAITimer, navigateRoute]);

  const handleUndo = useCallback(() => {
    if (history.length === 0 || phase === 'TITLE_MENU') return;
    clearAITimer();
    setShowVictoryModal(false);
    setPendingPromotion(null);
    setSelectedSquare(null);

    let pliesToUndo = 1;
    if (
      prefs.mode === 'ai' &&
      history.length >= 2 &&
      history[history.length - 1].turn !== humanColor
    ) {
      pliesToUndo = 2;
    }

    const targetIndex = Math.max(0, history.length - pliesToUndo);
    const restored = history[targetIndex].stateBefore;

    setHistory((prev) => prev.slice(0, targetIndex));
    setPosition(restored);
    setAnimationKey(0);
    recordedGameRef.current = false;
    setPhase('PLAYING');
  }, [history, phase, clearAITimer, prefs.mode, humanColor]);

  const handleSquareClick = useCallback(
    (sq: Square) => {
      if (phase !== 'PLAYING' || route !== 'play' || isAITurn || pendingPromotion) return;

      const clickedPiece = position.board[sq.row][sq.col];
      if (selectedSquare) {
        if (sameSquare(selectedSquare, sq)) {
          setSelectedSquare(null);
          return;
        }
        const matchingMoves = legalMovesForSelected.filter((m) => sameSquare(m.to, sq));
        if (matchingMoves.length > 0) {
          if (matchingMoves.some((m) => Boolean(m.promotion))) {
            setPendingPromotion({ moves: matchingMoves, color: position.turn });
            return;
          }
          executeMove(matchingMoves[0]);
          return;
        }
      }

      if (clickedPiece && clickedPiece.color === position.turn) setSelectedSquare(sq);
      else setSelectedSquare(null);
    },
    [phase, route, isAITurn, pendingPromotion, position, selectedSquare, legalMovesForSelected, executeMove]
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        if (showRules) setShowRules(false);
        else if (pendingPromotion) setPendingPromotion(null);
        else setSelectedSquare(null);
      } else if ((e.key === 'f' || e.key === 'F') && route === 'play') {
        setFlipped((v) => !v);
      } else if ((e.key === 'z' || e.key === 'Z') && route === 'play' && phase !== 'TITLE_MENU') {
        handleUndo();
      } else if (e.key === 'b' || e.key === 'B') {
        setPrefs((p) => ({ ...p, showAllBounces: !p.showAllBounces }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showRules, pendingPromotion, phase, route, handleUndo]);

  const moveRows = useMemo(() => {
    const rows: { num: number; white?: HistoryEntry; black?: HistoryEntry }[] = [];
    for (const entry of history) {
      if (entry.turn === 'w') rows.push({ num: entry.fullMoveNumber, white: entry });
      else {
        const last = rows[rows.length - 1];
        if (last && last.num === entry.fullMoveNumber) last.black = entry;
        else rows.push({ num: entry.fullMoveNumber, black: entry });
      }
    }
    return rows;
  }, [history]);

  const turnLabel = position.turn === 'w' ? 'White' : 'Black';
  const topSideColor: Color = flipped ? 'w' : 'b';
  const bottomSideColor: Color = flipped ? 'b' : 'w';

  const getPlayerTitle = (color: Color): string => {
    if (prefs.mode === 'pvp') return color === 'w' ? 'White' : 'Black';
    return color === humanColor
      ? `You (${color === 'w' ? 'White' : 'Black'})`
      : `Computer (${prefs.difficulty === 'strong' ? 'Strong' : 'Casual'})`;
  };

  const getCapturedFor = (color: Color): Piece[] =>
    color === 'w' ? position.capturedByWhite : position.capturedByBlack;

  const getAdvFor = (color: Color): number =>
    color === 'w' ? Math.max(0, materialAdv) : Math.max(0, -materialAdv);

  const victoryName = position.winner
    ? prefs.mode === 'ai'
      ? position.winner === humanColor
        ? position.winner === 'w'
          ? 'White (You)'
          : 'Black (You)'
        : position.winner === 'w'
        ? 'White (Computer)'
        : 'Black (Computer)'
      : position.winner === 'w'
      ? 'White'
      : 'Black'
    : '';

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="w-full border-b border-line bg-canvas/95 sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={returnToSetup}
            className="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink hover:text-brass-soft transition-colors whitespace-nowrap shrink-0"
          >
            Ricochet Chess
          </button>

          {/* Zone 2: Clean single-line text nav links */}
          <nav className="hidden sm:flex items-center gap-6 text-sm font-medium text-ink-muted">
            <button
              type="button"
              onClick={() => navigateRoute('play')}
              className={`hover:text-ink transition-colors whitespace-nowrap shrink-0 ${
                route === 'play' ? 'text-ink' : ''
              }`}
            >
              Play
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('lobby')}
              className={`hover:text-ink transition-colors whitespace-nowrap shrink-0 ${
                route === 'lobby' ? 'text-ink' : ''
              }`}
            >
              Lobby
            </button>
            <button
              type="button"
              onClick={() => navigateRoute('leaderboard')}
              className={`hover:text-ink transition-colors whitespace-nowrap shrink-0 ${
                route === 'leaderboard' ? 'text-ink' : ''
              }`}
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="hover:text-ink transition-colors whitespace-nowrap shrink-0"
            >
              Rules
            </button>
          </nav>

          {/* Zone 3: 1 primary auth / account control */}
          <div className="flex items-center gap-2.5 shrink-0">
            {!authReady ? (
              <span className="text-xs text-ink-muted whitespace-nowrap">...</span>
            ) : profile || authUser ? (
              <div className="flex items-center gap-2.5">
                <div className="hidden md:flex items-center gap-2">
                  <PlayerAvatar
                    name={profile?.displayName ?? authUser?.displayName ?? 'Player'}
                    photoURL={profile?.photoURL ?? authUser?.photoURL ?? ''}
                  />
                  <span className="text-xs font-medium text-ink max-w-[110px] truncate">
                    {profile?.displayName ?? authUser?.displayName ?? 'Player'}
                  </span>
                  {profile && (
                    <span className="font-mono text-xs text-brass-soft tabular-nums">
                      {profile.rating}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title="Sign out"
                  aria-label="Sign out"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface-elevated text-xs font-medium text-ink-muted hover:text-ink transition-colors whitespace-nowrap shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                disabled={authBusy}
                className="px-4 py-1.5 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
              >
                {authBusy ? 'Signing in...' : 'Sign in'}
              </button>
            )}
          </div>
        </div>

        {/* Mobile compact nav row */}
        <div className="sm:hidden flex items-center justify-around border-t border-line/60 px-2 h-9 text-xs font-medium text-ink-muted">
          <button
            type="button"
            onClick={() => navigateRoute('play')}
            className={route === 'play' ? 'text-ink' : ''}
          >
            Play
          </button>
          <button
            type="button"
            onClick={() => navigateRoute('lobby')}
            className={route === 'lobby' ? 'text-ink' : ''}
          >
            Lobby
          </button>
          <button
            type="button"
            onClick={() => navigateRoute('leaderboard')}
            className={route === 'leaderboard' ? 'text-ink' : ''}
          >
            Leaderboard
          </button>
          <button type="button" onClick={() => setShowRules(true)}>
            Rules
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-5 lg:py-7 flex items-center">
        {route === 'lobby' && (
          <LobbyView
            profile={profile}
            onSignIn={() => void handleSignIn()}
            onJoinGame={openOnlineGame}
            onCreateClick={() => {
              setSetupMode('online');
              setPhase('TITLE_MENU');
              navigateRoute('play');
            }}
          />
        )}

        {route === 'leaderboard' && (
          <LeaderboardView profile={profile} onSignIn={() => void handleSignIn()} />
        )}

        {route === 'online_game' && activeOnlineGameId && (
          <OnlineGameRoom
            gameId={activeOnlineGameId}
            profile={profile}
            muted={prefs.muted}
            showAllBounces={prefs.showAllBounces}
            onToggleMute={() => setPrefs((p) => ({ ...p, muted: !p.muted }))}
            onToggleBounces={() =>
              setPrefs((p) => ({ ...p, showAllBounces: !p.showAllBounces }))
            }
            onOpenRules={() => setShowRules(true)}
            onSignIn={() => void handleSignIn()}
            onProfileUpdated={setProfile}
            onNavigateGame={openOnlineGame}
            onExitToLobby={() => navigateRoute('lobby')}
          />
        )}

        {route === 'play' && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_376px] xl:grid-cols-[minmax(0,1fr)_400px] gap-6 lg:gap-8 items-start">
            {/* Board Column */}
            <section className="w-full flex flex-col gap-2.5">
              {phase !== 'TITLE_MENU' && (
                <div className="max-w-[min(78vh,660px)] w-full mx-auto flex items-center justify-between gap-4 px-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                        topSideColor === 'w'
                          ? 'bg-[#FAF6EE] border-[#242830]'
                          : 'bg-[#1E222A] border-[#9BA3B0]/60'
                      }`}
                    />
                    <span className="text-sm font-medium text-ink truncate">
                      {getPlayerTitle(topSideColor)}
                    </span>
                    {position.turn === topSideColor && phase === 'PLAYING' && (
                      <span className="text-xs text-brass whitespace-nowrap shrink-0">
                        {aiThinking && isAITurn ? 'Thinking...' : 'To move'}
                      </span>
                    )}
                  </div>
                  <CapturedRow
                    pieces={getCapturedFor(topSideColor)}
                    advantage={getAdvFor(topSideColor)}
                  />
                </div>
              )}

              <ChessBoard
                position={
                  phase === 'TITLE_MENU'
                    ? createInitialPosition(prefs.variantRules)
                    : position
                }
                flipped={flipped}
                interactive={phase === 'PLAYING' && !isAITurn && !pendingPromotion}
                selectedSquare={selectedSquare}
                legalMovesForSelected={legalMovesForSelected}
                showAllBounces={prefs.showAllBounces}
                kingThreatMoves={kingThreatMoves}
                animationKey={animationKey}
                onSquareClick={handleSquareClick}
              />

              {phase !== 'TITLE_MENU' && (
                <div className="max-w-[min(78vh,660px)] w-full mx-auto flex items-center justify-between gap-4 px-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-3.5 h-3.5 rounded-full border shrink-0 ${
                        bottomSideColor === 'w'
                          ? 'bg-[#FAF6EE] border-[#242830]'
                          : 'bg-[#1E222A] border-[#9BA3B0]/60'
                      }`}
                    />
                    <span className="text-sm font-medium text-ink truncate">
                      {getPlayerTitle(bottomSideColor)}
                    </span>
                    {position.turn === bottomSideColor && phase === 'PLAYING' && (
                      <span className="text-xs text-brass whitespace-nowrap shrink-0">
                        To move
                      </span>
                    )}
                  </div>
                  <CapturedRow
                    pieces={getCapturedFor(bottomSideColor)}
                    advantage={getAdvFor(bottomSideColor)}
                  />
                </div>
              )}
            </section>

            {/* Right Rail */}
            <aside className="w-full">
              {phase === 'TITLE_MENU' ? (
                <div className="rounded-xl border border-line bg-surface p-6 animate-settle-in">
                  <h1 className="font-display text-3xl font-semibold tracking-tight text-ink leading-[1.15] text-balance">
                    Chess with 90° bishop ricochets
                  </h1>
                  <p className="mt-2.5 text-sm leading-relaxed text-ink-muted">
                    Standard 8×8 starting position. Only Bishops can bounce once off an
                    empty edge square onto the perpendicular diagonal starting Move 2.
                    Capture the enemy King to win.
                  </p>

                  <div className="mt-5 flex items-center gap-4">
                    <BounceDiagram />
                    <ul className="space-y-2 text-xs leading-relaxed text-ink-muted">
                      <li>
                        <span className="text-ink font-medium">Move 1 locked.</span>{' '}
                        Bounces open on Move 2.
                      </li>
                      <li>
                        <span className="text-ink font-medium">Empty edge only.</span>{' '}
                        1 bounce max per move.
                      </li>
                      <li>
                        <span className="text-ink font-medium">Queens excluded.</span>{' '}
                        No check or checkmate.
                      </li>
                    </ul>
                  </div>

                  {/* Mode Switch: Online | Computer | Pass & Play */}
                  <div className="mt-6 pt-5 border-t border-line space-y-4">
                    <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-canvas border border-line">
                      {(
                        [
                          { id: 'online', label: 'Online' },
                          { id: 'ai', label: 'Computer' },
                          { id: 'pvp', label: 'Pass & Play' },
                        ] as { id: SetupMode; label: string }[]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSetupMode(tab.id)}
                          className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            setupMode === tab.id
                              ? 'bg-surface-elevated text-ink shadow-sm'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <VariantPicker
                      value={prefs.variantRules}
                      onChange={(next) => setPrefs((p) => ({ ...p, variantRules: next }))}
                    />

                    {setupMode === 'online' ? (
                      <div className="space-y-3.5">
                        <div>
                          <label className="block text-xs font-medium text-ink-muted mb-1.5">
                            Time control
                          </label>
                          <div className="grid grid-cols-5 gap-1 p-1 rounded-lg bg-canvas border border-line">
                            {(Object.keys(TIME_CONTROLS) as TimeControlKey[]).map((key) => (
                              <button
                                key={key}
                                type="button"
                                onClick={() => setTimeControl(key)}
                                className={`py-1.5 rounded-md text-[11px] font-mono transition-colors whitespace-nowrap ${
                                  timeControl === key
                                    ? 'bg-surface-elevated text-ink'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                {key === 'untimed' ? '∞' : key}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-ink-muted mb-1.5">
                            Play as
                          </label>
                          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-canvas border border-line">
                            {(['w', 'b', 'random'] as const).map((side) => (
                              <button
                                key={side}
                                type="button"
                                onClick={() => setOnlineSide(side)}
                                className={`py-1.5 rounded-md text-xs font-medium transition-colors ${
                                  onlineSide === side
                                    ? 'bg-surface-elevated text-ink'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                {side === 'w' ? 'White' : side === 'b' ? 'Black' : 'Random'}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setOnlinePublic((v) => !v)}
                            className="py-2 px-3 rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink transition-colors"
                          >
                            {onlinePublic ? 'Public lobby' : 'Private link'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setOnlineRated((v) => !v)}
                            className="py-2 px-3 rounded-lg border border-line bg-canvas text-ink-muted hover:text-ink transition-colors"
                          >
                            {onlineRated ? 'Rated (Elo)' : 'Casual'}
                          </button>
                        </div>

                        {authError && (
                          <p className="text-xs text-[#E87A6C] break-words">{authError}</p>
                        )}

                        <button
                          type="button"
                          onClick={() => void handleCreateOnlineGame()}
                          disabled={creatingGame}
                          className="w-full py-3 rounded-lg bg-brass text-[#14161A] text-sm font-semibold hover:bg-brass-soft disabled:opacity-60 transition-colors"
                        >
                          {creatingGame
                            ? 'Creating room...'
                            : profile
                            ? 'Create Online Game'
                            : 'Sign in to Play Online'}
                        </button>

                        {profile && (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              const cleaned = joinCode
                                .trim()
                                .toUpperCase()
                                .replace(/[^A-Z0-9_-]/g, '');
                              if (cleaned.length >= 4) openOnlineGame(cleaned);
                            }}
                            className="flex items-center gap-2 pt-1"
                          >
                            <input
                              type="text"
                              value={joinCode}
                              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                              placeholder="Enter room code"
                              maxLength={12}
                              className="flex-1 px-3 py-2 rounded-lg border border-line bg-canvas text-xs font-mono text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-brass"
                            />
                            <button
                              type="submit"
                              disabled={joinCode.trim().length < 4}
                              className="px-4 py-2 rounded-lg border border-line bg-surface-elevated text-xs font-medium text-ink hover:bg-[#2A303C] disabled:opacity-40 transition-colors"
                            >
                              Join
                            </button>
                          </form>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {setupMode === 'ai' && (
                          <>
                            <div>
                              <label className="block text-xs font-medium text-ink-muted mb-1.5">
                                Difficulty
                              </label>
                              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-canvas border border-line">
                                {(['casual', 'strong'] as AIDifficulty[]).map((diff) => (
                                  <button
                                    key={diff}
                                    type="button"
                                    onClick={() => setPrefs((p) => ({ ...p, difficulty: diff }))}
                                    className={`py-2 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                                      prefs.difficulty === diff
                                        ? 'bg-surface-elevated text-ink shadow-sm'
                                        : 'text-ink-muted hover:text-ink'
                                    }`}
                                  >
                                    {diff === 'casual' ? 'Casual' : 'Strong'}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-medium text-ink-muted mb-1.5">
                                Play as
                              </label>
                              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-canvas border border-line">
                                {(['w', 'b', 'random'] as const).map((side) => (
                                  <button
                                    key={side}
                                    type="button"
                                    onClick={() => setPrefs((p) => ({ ...p, playerSide: side }))}
                                    className={`py-2 px-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                                      prefs.playerSide === side
                                        ? 'bg-surface-elevated text-ink shadow-sm'
                                        : 'text-ink-muted hover:text-ink'
                                    }`}
                                  >
                                    {side === 'w' ? 'White' : side === 'b' ? 'Black' : 'Random'}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => startLocalGame(setupMode === 'ai' ? 'ai' : 'pvp')}
                          className="w-full py-3 rounded-lg bg-brass text-[#14161A] text-sm font-semibold hover:bg-brass-soft transition-colors"
                        >
                          Start Local Game
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-line bg-surface flex flex-col max-h-[min(78vh,660px)] overflow-hidden animate-settle-in">
                  <div className="p-5 border-b border-line">
                    <div className="flex items-baseline justify-between gap-3">
                      <h2 className="font-display text-xl font-semibold text-ink">
                        {position.winner
                          ? `${victoryName} wins`
                          : position.isDraw
                          ? 'Draw'
                          : `${turnLabel} to move`}
                      </h2>
                      <span className="font-mono text-xs text-ink-muted tabular-nums shrink-0">
                        Move {position.fullMoveNumber}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-ink-muted">
                      <span className={bouncesActive ? 'text-brass-soft font-medium' : ''}>
                        {bouncesActive
                          ? position.rules.maxBounces === 2
                            ? '2× bishop bounces active'
                            : 'Bishop edge bounces active'
                          : 'No bounces on Move 1'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {position.rules.bankShotOnly
                          ? 'Bank-shot King capture'
                          : 'Capture King to win'}
                      </span>
                      {!isClassicRules(position.rules) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-brass-soft">
                            {formatRulesSummary(position.rules)}
                          </span>
                        </>
                      )}
                    </div>

                    {kingThreatMoves.length > 0 && !position.winner && (
                      <p className="mt-2.5 text-xs font-medium text-[#E87A6C]">
                        King is under{' '}
                        {kingThreatMoves.some((m) => m.bounceSquare) ? 'bounce ' : ''}attack
                        {' — '}no check restriction applies.
                      </p>
                    )}

                    {phase === 'GAME_OVER' && !showVictoryModal && (
                      <button
                        type="button"
                        onClick={() => startLocalGame()}
                        className="mt-3 w-full py-2 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors inline-flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Play Again
                      </button>
                    )}
                  </div>

                  <div className="flex-1 overflow-y-auto move-scroll px-5 py-3 min-h-[180px]">
                    {moveRows.length === 0 ? (
                      <p className="py-10 text-center text-xs text-ink-muted">
                        Select a piece on the board to make your first move.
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
                                    <span
                                      className={
                                        row.white.move.isKingCapture
                                          ? 'text-brass-soft font-semibold'
                                          : ''
                                      }
                                    >
                                      {row.white.notation}
                                    </span>
                                    {row.white.bounceLabel && (
                                      <span className="text-[10px] text-brass">
                                        via {row.white.bounceLabel}
                                      </span>
                                    )}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 text-ink">
                                {row.black && (
                                  <span className="inline-flex items-center gap-1.5">
                                    <span
                                      className={
                                        row.black.move.isKingCapture
                                          ? 'text-brass-soft font-semibold'
                                          : ''
                                      }
                                    >
                                      {row.black.notation}
                                    </span>
                                    {row.black.bounceLabel && (
                                      <span className="text-[10px] text-brass">
                                        via {row.black.bounceLabel}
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
                    <div ref={moveListEndRef} />
                  </div>

                  <div className="px-5 py-2.5 border-t border-line flex items-center gap-4 text-[11px] text-ink-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rotate-45 border-[1.5px] border-brass bg-[#FAF6EE]/80 inline-block" />
                      Bounce
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-ink-muted/60 inline-block" />
                      Direct
                    </span>
                    <span className="ml-auto font-mono text-[10px] text-ink-muted/70">
                      Z undo · F flip · B rays
                    </span>
                  </div>

                  <div className="p-3 border-t border-line bg-canvas/50 grid grid-cols-5 gap-1">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={history.length === 0}
                      title="Undo move (Z)"
                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated disabled:opacity-35 transition-colors"
                    >
                      <Undo2 className="h-4 w-4" />
                      <span>Undo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFlipped((f) => !f)}
                      title="Flip board (F)"
                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors"
                    >
                      <ArrowLeftRight className="h-4 w-4" />
                      <span>Flip</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPrefs((p) => ({ ...p, showAllBounces: !p.showAllBounces }))}
                      title="Preview all bishop bounces (B)"
                      className={`flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium transition-colors ${
                        prefs.showAllBounces
                          ? 'text-brass bg-brass/12'
                          : 'text-ink-muted hover:text-ink hover:bg-surface-elevated'
                      }`}
                    >
                      <CornerRightUp className="h-4 w-4" />
                      <span>Rays</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPrefs((p) => ({ ...p, muted: !p.muted }))}
                      title={prefs.muted ? 'Unmute audio' : 'Mute audio'}
                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors"
                    >
                      {prefs.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                      <span>{prefs.muted ? 'Muted' : 'Sound'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowRules(true)}
                      title="Rules"
                      className="flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors"
                    >
                      <BookOpen className="h-4 w-4" />
                      <span>Rules</span>
                    </button>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}
      </main>

      {pendingPromotion && (
        <PromotionModal
          color={pendingPromotion.color}
          onSelect={(pieceType) => {
            const chosen = pendingPromotion.moves.find((m) => m.promotion === pieceType);
            if (chosen) executeMove(chosen);
          }}
          onCancel={() => setPendingPromotion(null)}
        />
      )}

      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {route === 'play' && phase === 'GAME_OVER' && showVictoryModal && (
        <VictoryOverlay
          position={position}
          totalPlies={history.length}
          playerLabel={victoryName}
          onPlayAgain={() => startLocalGame()}
          onOpenSetup={returnToSetup}
          onClose={() => setShowVictoryModal(false)}
        />
      )}
    </div>
  );
}
