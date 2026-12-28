import React, { useEffect, useState } from 'react';
import { Clock, Copy, Check, Plus, RefreshCw, Users } from 'lucide-react';
import {
  OnlineGame,
  PlayerProfile,
  TIME_CONTROLS,
  fetchLeaderboard,
  fetchMyGames,
  subscribeOpenLobbyGames,
} from '../firebase/onlineService';
import { decodeVariantRules, formatRulesSummary, isClassicRules } from '../game/rules';

export function formatClockMs(ms: number): string {
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const PlayerAvatar: React.FC<{
  name: string;
  photoURL?: string;
  size?: 'sm' | 'md';
}> = ({ name, photoURL, size = 'sm' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const cls = size === 'sm' ? 'w-7 h-7 text-xs' : 'w-9 h-9 text-sm';
  const initial = (name || 'P').charAt(0).toUpperCase();

  if (photoURL && !imgFailed) {
    return (
      <img
        src={photoURL}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${cls} rounded-full object-cover border border-line shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${cls} rounded-full bg-surface-elevated border border-line flex items-center justify-center font-semibold text-ink shrink-0`}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
};

interface LobbyViewProps {
  profile: PlayerProfile | null;
  onSignIn: () => void;
  onJoinGame: (gameId: string) => void;
  onCreateClick: () => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({
  profile,
  onSignIn,
  onJoinGame,
  onCreateClick,
}) => {
  const [openGames, setOpenGames] = useState<OnlineGame[]>([]);
  const [myGames, setMyGames] = useState<OnlineGame[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [loadingMyGames, setLoadingMyGames] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) {
      setOpenGames([]);
      return;
    }
    const unsub = subscribeOpenLobbyGames((games) => setOpenGames(games));
    return unsub;
  }, [profile]);

  const loadMyGames = async () => {
    if (!profile) return;
    setLoadingMyGames(true);
    try {
      const list = await fetchMyGames(profile.uid);
      setMyGames(list);
    } finally {
      setLoadingMyGames(false);
    }
  };

  useEffect(() => {
    if (profile) void loadMyGames();
  }, [profile?.uid]);

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center animate-settle-in">
        <Users className="h-9 w-9 mx-auto text-brass" />
        <h1 className="mt-4 font-display text-3xl font-semibold text-ink">
          Online Lobby
        </h1>
        <p className="mt-2 text-sm text-ink-muted leading-relaxed">
          Sign in with Google to create live games, accept open challenges, share
          invite links, and track your Elo rating.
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

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleaned.length >= 4) onJoinGame(cleaned);
  };

  const handleCopy = (id: string) => {
    const url = `${window.location.origin}${window.location.pathname}?game=${id}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  return (
    <div className="w-full max-w-[1040px] mx-auto space-y-8 animate-settle-in">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-line pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">Lobby</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Join an open challenge or share a room code with a friend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Room code"
              maxLength={12}
              className="w-32 px-3 py-2 rounded-lg border border-line bg-surface text-xs font-mono text-ink placeholder:text-ink-muted/60 focus:outline-none focus:border-brass"
            />
            <button
              type="submit"
              disabled={joinCode.trim().length < 4}
              className="px-3.5 py-2 rounded-lg border border-line bg-surface-elevated text-xs font-medium text-ink hover:bg-[#2A303C] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              Join
            </button>
          </form>

          <button
            type="button"
            onClick={onCreateClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Game
          </button>
        </div>
      </div>

      {/* Open Public Challenges */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-ink">Open Challenges</h2>
          <span className="text-xs text-ink-muted tabular-nums">
            {openGames.length} waiting
          </span>
        </div>

        {openGames.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-8 text-center">
            <p className="text-sm text-ink-muted">
              No public challenges waiting right now. Create one and share the link.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-ink-muted border-b border-line">
                    <th className="py-3 px-4 font-normal">Player</th>
                    <th className="py-3 px-4 font-normal">Time</th>
                    <th className="py-3 px-4 font-normal">Side</th>
                    <th className="py-3 px-4 font-normal">Type</th>
                    <th className="py-3 px-4 font-normal text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {openGames.map((g) => {
                    const hostName = g.whiteUid ? g.whiteName : g.blackName;
                    const hostRating = g.whiteUid ? g.whiteRating : g.blackRating;
                    const hostPhoto = g.whiteUid ? g.whitePhoto : g.blackPhoto;
                    const isMine = g.creatorUid === profile.uid;
                    const tc = TIME_CONTROLS[g.timeControl];
                    return (
                      <tr key={g.id} className="border-b border-line/50 last:border-b-0">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <PlayerAvatar name={hostName} photoURL={hostPhoto} />
                            <div className="min-w-0">
                              <div className="font-medium text-ink truncate">
                                {hostName}
                              </div>
                              <div className="font-mono text-xs text-ink-muted tabular-nums">
                                {hostRating}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-ink tabular-nums">
                            <Clock className="h-3.5 w-3.5 text-ink-muted" />
                            {tc.label}
                          </span>
                          <div className="text-[11px] text-ink-muted">{tc.group}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">
                          {isMine
                            ? g.hostColor === 'w'
                              ? 'White'
                              : 'Black'
                            : g.whiteUid === ''
                            ? 'Play White'
                            : 'Play Black'}
                        </td>
                        <td className="py-3 px-4 text-xs text-ink-muted">
                          <div>{g.rated ? 'Rated' : 'Casual'}</div>
                          {!isClassicRules(decodeVariantRules(g.variantCode)) && (
                            <div className="text-[11px] text-brass-soft">
                              {formatRulesSummary(decodeVariantRules(g.variantCode))}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            {isMine && (
                              <button
                                type="button"
                                onClick={() => handleCopy(g.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-line text-xs text-ink-muted hover:text-ink transition-colors"
                              >
                                {copiedId === g.id ? (
                                  <Check className="h-3.5 w-3.5 text-brass" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                                Link
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onJoinGame(g.id)}
                              className="px-3.5 py-1.5 rounded-md bg-brass text-[#14161A] text-xs font-semibold hover:bg-brass-soft transition-colors whitespace-nowrap"
                            >
                              {isMine ? 'Open' : 'Accept'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Your Active & Recent Online Games */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-ink">Your Games</h2>
          <button
            type="button"
            onClick={() => void loadMyGames()}
            disabled={loadingMyGames}
            className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMyGames ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {myGames.length === 0 ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-center text-xs text-ink-muted">
            Your active and finished online matches will appear here.
          </div>
        ) : (
          <div className="rounded-xl border border-line bg-surface overflow-hidden">
            <div className="divide-y divide-line/60">
              {myGames.map((g) => {
                const amWhite = g.whiteUid === profile.uid;
                const oppName = amWhite
                  ? g.blackName || 'Waiting for opponent...'
                  : g.whiteName || 'Waiting for opponent...';
                const oppRating = amWhite ? g.blackRating : g.whiteRating;
                const myTurn =
                  g.status === 'active' &&
                  ((g.turn === 'w' && amWhite) || (g.turn === 'b' && !amWhite));
                const outcome =
                  g.status === 'finished'
                    ? g.winner === ''
                      ? 'Draw'
                      : (g.winner === 'w') === amWhite
                      ? 'Won'
                      : 'Lost'
                    : g.status === 'aborted'
                    ? 'Aborted'
                    : g.status === 'waiting'
                    ? 'Waiting'
                    : myTurn
                    ? 'Your turn'
                    : 'Their turn';
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onJoinGame(g.id)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-4 text-left hover:bg-surface-elevated/70 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm text-ink">
                        <span className="font-medium truncate">vs {oppName}</span>
                        {oppRating > 0 && (
                          <span className="font-mono text-xs text-ink-muted tabular-nums">
                            {oppRating}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-muted font-mono tabular-nums">
                        <span>{g.id}</span>
                        <span aria-hidden="true">·</span>
                        <span>{TIME_CONTROLS[g.timeControl].label}</span>
                        <span aria-hidden="true">·</span>
                        <span>Move {g.fullMoveNumber}</span>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        myTurn
                          ? 'text-brass'
                          : outcome === 'Won'
                          ? 'text-[#6CC48F]'
                          : outcome === 'Lost'
                          ? 'text-[#E87A6C]'
                          : 'text-ink-muted'
                      }`}
                    >
                      {outcome}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};

interface LeaderboardViewProps {
  profile: PlayerProfile | null;
  onSignIn: () => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  profile,
  onSignIn,
}) => {
  const [leaders, setLeaders] = useState<PlayerProfile[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = async () => {
    if (!profile) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchLeaderboard();
      setLeaders(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? 'Could not load leaderboard right now.' : 'Unknown error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (profile) void load();
  }, [profile?.uid]);

  if (!profile) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center animate-settle-in">
        <h1 className="font-display text-3xl font-semibold text-ink">Leaderboard</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Sign in with Google to view top Ricochet Chess players and ratings.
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

  return (
    <div className="w-full max-w-[920px] mx-auto space-y-5 animate-settle-in">
      <div className="flex items-end justify-between border-b border-line pb-5">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">Leaderboard</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Top players ranked by Elo rating.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-ink transition-colors"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="rounded-xl border border-line bg-surface overflow-hidden">
        {errorMsg ? (
          <p className="p-8 text-center text-sm text-[#E87A6C]">{errorMsg}</p>
        ) : leaders.length === 0 && !loading ? (
          <p className="p-8 text-center text-sm text-ink-muted">
            No players ranked yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-ink-muted border-b border-line">
                  <th className="py-3 px-4 font-normal w-14">Rank</th>
                  <th className="py-3 px-4 font-normal">Player</th>
                  <th className="py-3 px-4 font-normal text-right">Rating</th>
                  <th className="py-3 px-4 font-normal text-right">W / L / D</th>
                  <th className="py-3 px-4 font-normal text-right">Bounce Wins</th>
                </tr>
              </thead>
              <tbody>
                {leaders.map((p, idx) => {
                  const isMe = p.uid === profile.uid;
                  return (
                    <tr
                      key={p.uid}
                      className={`border-b border-line/50 last:border-b-0 ${
                        isMe ? 'bg-brass/10' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono text-xs text-ink-muted">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar name={p.displayName} photoURL={p.photoURL} />
                          <span className="font-medium text-ink">
                            {p.displayName}
                            {isMe ? ' (You)' : ''}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-brass-soft">
                        {p.rating}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-ink-muted">
                        {p.wins} / {p.losses} / {p.draws}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-ink-muted">
                        {p.bounceWins}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
