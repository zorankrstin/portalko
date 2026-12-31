import { createContext, useContext, useState, useEffect, useMemo, useRef, ReactNode } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';
import { useAuth } from './AuthContext';
import {
  subscribeToUserLikes,
  subscribeToUserReactions,
  toggleItemReactionInFirestore,
} from '../services/firestoreService';
import { adjustExternalLikeCountInFirestore } from '../services/likeCountsService';
import { sendTargetAuthorNotification } from '../services/fcmService';
import type { PostDetailType } from '../types';

export type LikeTargetType = PostDetailType | 'news' | 'ad' | 'event' | 'blog' | 'deal' | 'post';
export type ReactionType = 'like' | 'love' | 'dislike';

interface LikeContextType {
  likedIds: string[];
  isLiked: (id: string, likedBy?: string[]) => boolean;
  getLikesCount: (id: string, initialCount?: number | string) => number;
  toggleLike: (
    id: string,
    options?: {
      targetType?: LikeTargetType;
      initialCount?: number | string;
      title?: string;
      authorId?: string;
      likedBy?: string[];
      targetUrl?: string;
    }
  ) => Promise<{ success: boolean; liked: boolean; newCount: number }>;

  // Rich reactions additions:
  reactions: Record<string, ReactionType | null>;
  getReaction: (id: string) => ReactionType | null;
  getReactionsCounts: (
    id: string,
    initialCounts?: { likes?: number; loves?: number; dislikes?: number }
  ) => { likes: number; loves: number; dislikes: number };
  toggleReaction: (
    id: string,
    reaction: ReactionType,
    options?: {
      targetType?: LikeTargetType;
      initialCounts?: { likes?: number; loves?: number; dislikes?: number };
      title?: string;
      authorId?: string;
      likedBy?: string[];
      targetUrl?: string;
    }
  ) => Promise<{
    success: boolean;
    reaction: ReactionType | null;
    counts: { likes: number; loves: number; dislikes: number };
  }>;
}

const LikeContext = createContext<LikeContextType | undefined>(undefined);

const STORAGE_LIKES_PREFIX = 'portal_user_likes_';
const STORAGE_REACTIONS_PREFIX = 'portal_user_reactions_';

function cleanDocId(rawId: string): string {
  if (!rawId) return '';
  return rawId.toLowerCase().trim().replace(/^(event|ad|deal|blog|post)-/, '');
}

function readCachedUserLikes(userIds: string[]): string[] {
  const merged = new Set<string>();
  for (const uid of userIds) {
    try {
      const stored = localStorage.getItem(`${STORAGE_LIKES_PREFIX}${uid}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => {
            if (typeof id === 'string' && id.trim()) merged.add(id.trim());
          });
        }
      }
    } catch {
      // ignore storage parse error
    }
  }
  return Array.from(merged);
}

function readCachedUserReactions(userIds: string[]): Record<string, ReactionType | null> {
  const merged: Record<string, ReactionType | null> = {};
  for (const uid of userIds) {
    try {
      const stored = localStorage.getItem(`${STORAGE_REACTIONS_PREFIX}${uid}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([k, v]) => {
            if (v === 'like' || v === 'love' || v === 'dislike') {
              merged[k] = v;
            }
          });
        }
      }
    } catch {
      // ignore storage parse error
    }
  }
  return merged;
}

function writeUserCache(
  userIds: string[],
  nextLikedIds: string[],
  nextReactions: Record<string, ReactionType | null>
) {
  for (const uid of userIds) {
    try {
      localStorage.setItem(`${STORAGE_LIKES_PREFIX}${uid}`, JSON.stringify(nextLikedIds));
      localStorage.setItem(`${STORAGE_REACTIONS_PREFIX}${uid}`, JSON.stringify(nextReactions));
    } catch {
      // ignore quota error
    }
  }
}

export function LikeProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useAuth();
  const [fbAuthUid, setFbAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFbAuthUid(fbUser?.uid || null);
    });
    return () => unsubscribe();
  }, []);

  const currentUserId = currentUser?.id || fbAuthUid || null;

  // All known IDs belonging to the currently logged-in user (portal user ID, Firebase Auth UID, linked Google ID, alternateIds)
  const userIdentityIds = useMemo(() => {
    if (!currentUser && !fbAuthUid) return [] as string[];
    const ids = new Set<string>();
    if (currentUser?.id) ids.add(currentUser.id);
    if (fbAuthUid) ids.add(fbAuthUid);
    if (currentUser?.googleId) ids.add(currentUser.googleId);
    if (Array.isArray(currentUser?.alternateIds)) {
      currentUser.alternateIds.forEach((alt) => {
        if (typeof alt === 'string' && alt.trim()) ids.add(alt.trim());
      });
    }
    return Array.from(ids);
  }, [currentUser?.id, currentUser?.googleId, currentUser?.alternateIds, fbAuthUid, currentUser]);

  const userIdentityKey = userIdentityIds.join('|');

  const [likedIds, setLikedIds] = useState<string[]>(() =>
    userIdentityIds.length > 0 ? readCachedUserLikes(userIdentityIds) : []
  );
  const [reactions, setReactions] = useState<Record<string, ReactionType | null>>(() =>
    userIdentityIds.length > 0 ? readCachedUserReactions(userIdentityIds) : {}
  );

  // In-session optimistic count overrides (never persisted stale across logins)
  const [countsOverride, setCountsOverride] = useState<Record<string, number>>({});
  const [reactionsCounts, setReactionsCounts] = useState<
    Record<string, { likes: number; loves: number; dislikes: number }>
  >({});

  // Track recent explicit user toggles so stale likedBy props don't briefly flicker before Firestore snapshot updates
  const recentToggleRef = useRef<Record<string, { reaction: ReactionType | null; timestamp: number }>>({});

  // Sync user likes & reactions from cache (immediately) + Firestore real-time across ALL identity IDs
  useEffect(() => {
    if (!currentUserId || userIdentityIds.length === 0) {
      setLikedIds([]);
      setReactions({});
      setCountsOverride({});
      setReactionsCounts({});
      recentToggleRef.current = {};
      return;
    }

    // Hydrate from localStorage cache immediately (never overwriting cache with empty state on login!)
    const cachedLikes = readCachedUserLikes(userIdentityIds);
    const cachedReactions = readCachedUserReactions(userIdentityIds);
    setLikedIds(cachedLikes);
    setReactions(cachedReactions);
    setCountsOverride({});
    setReactionsCounts({});

    const likesByUid: Record<string, string[]> = {};
    const reactionsByUid: Record<string, Record<string, 'like' | 'love' | 'dislike'>> = {};
    const loadedLikesUids = new Set<string>();
    const loadedReactionsUids = new Set<string>();

    const syncFromFirestoreState = () => {
      const mergedLikesSet = new Set<string>();
      const mergedReactions: Record<string, ReactionType | null> = {};

      // Preserve local cached likes/reactions for any UID whose Firestore listener hasn't emitted yet
      userIdentityIds.forEach((uid) => {
        if (loadedReactionsUids.has(uid)) {
          Object.entries(reactionsByUid[uid] || {}).forEach(([k, v]) => {
            mergedReactions[k] = v;
            const c = cleanDocId(k);
            if (c && mergedReactions[c] === undefined) mergedReactions[c] = v;
          });
        } else {
          Object.entries(readCachedUserReactions([uid])).forEach(([k, v]) => {
            if (v) {
              mergedReactions[k] = v;
              const c = cleanDocId(k);
              if (c && mergedReactions[c] === undefined) mergedReactions[c] = v;
            }
          });
        }
        if (loadedLikesUids.has(uid)) {
          (likesByUid[uid] || []).forEach((id) => {
            mergedLikesSet.add(id);
            const c = cleanDocId(id);
            if (c) mergedLikesSet.add(c);
          });
        } else {
          readCachedUserLikes([uid]).forEach((id) => {
            mergedLikesSet.add(id);
            const c = cleanDocId(id);
            if (c) mergedLikesSet.add(c);
          });
        }
      });

      // Ensure reactions with 'like' are also reflected in likedIds, and likes in reactions
      Object.entries(mergedReactions).forEach(([k, v]) => {
        if (v === 'like') {
          mergedLikesSet.add(k);
          const c = cleanDocId(k);
          if (c) mergedLikesSet.add(c);
        }
      });
      mergedLikesSet.forEach((id) => {
        if (mergedReactions[id] === undefined) {
          mergedReactions[id] = 'like';
        }
      });

      const nextLikes = Array.from(mergedLikesSet);
      setLikedIds(nextLikes);
      setReactions(mergedReactions);
      writeUserCache(userIdentityIds, nextLikes, mergedReactions);
    };

    const unsubscribers: Array<() => void> = [];

    userIdentityIds.forEach((uid) => {
      unsubscribers.push(
        subscribeToUserLikes(uid, (firestoreLikedIds) => {
          likesByUid[uid] = firestoreLikedIds || [];
          loadedLikesUids.add(uid);
          syncFromFirestoreState();
        })
      );

      unsubscribers.push(
        subscribeToUserReactions(uid, (firestoreReactions) => {
          reactionsByUid[uid] = firestoreReactions || {};
          loadedReactionsUids.add(uid);
          syncFromFirestoreState();
        })
      );
    });

    return () => {
      unsubscribers.forEach((unsub) => unsub());
    };
  }, [currentUserId, userIdentityKey]);

  const isLiked = (id: string, likedBy?: string[]): boolean => {
    if (!currentUserId || !id) return false;
    const clean = cleanDocId(id);

    // Honor recent explicit local toggle for up to 5 seconds while Firestore snapshot propagates
    const recent = recentToggleRef.current[id] || (clean ? recentToggleRef.current[clean] : undefined);
    if (recent && Date.now() - recent.timestamp < 5000) {
      return recent.reaction === 'like';
    }

    if (likedIds.includes(id)) return true;
    if (clean && likedIds.some((i) => cleanDocId(i) === clean)) return true;

    const r = getReaction(id);
    if (r === 'like') return true;

    // Also check authoritative likedBy array on the post/ad/event document itself
    if (Array.isArray(likedBy) && likedBy.length > 0) {
      if (userIdentityIds.some((uid) => likedBy.includes(uid))) {
        return true;
      }
    }

    return false;
  };

  const getReaction = (id: string): ReactionType | null => {
    if (!currentUserId || !id) return null;
    if (reactions[id] !== undefined) return reactions[id];
    const clean = cleanDocId(id);
    if (clean && reactions[clean] !== undefined) return reactions[clean];
    for (const key of Object.keys(reactions)) {
      if (cleanDocId(key) === clean) {
        return reactions[key];
      }
    }
    return null;
  };

  const parseCount = (cnt?: number | string): number => {
    if (typeof cnt === 'number') return cnt;
    if (typeof cnt === 'string') {
      const match = cnt.match(/\d+/);
      return match ? parseInt(match[0], 10) : 0;
    }
    return 0;
  };

  const getLikesCount = (id: string, initialCount?: number | string): number => {
    if (!id) return parseCount(initialCount);
    if (countsOverride[id] !== undefined) {
      return countsOverride[id];
    }
    const clean = cleanDocId(id);
    if (countsOverride[clean] !== undefined) {
      return countsOverride[clean];
    }
    for (const key of Object.keys(countsOverride)) {
      if (cleanDocId(key) === clean) {
        return countsOverride[key];
      }
    }
    return parseCount(initialCount);
  };

  const getReactionsCounts = (
    id: string,
    initialCounts?: { likes?: number; loves?: number; dislikes?: number }
  ): { likes: number; loves: number; dislikes: number } => {
    if (!id) {
      return {
        likes: parseCount(initialCounts?.likes),
        loves: parseCount(initialCounts?.loves),
        dislikes: parseCount(initialCounts?.dislikes),
      };
    }
    if (reactionsCounts[id] !== undefined) {
      return reactionsCounts[id];
    }
    const clean = cleanDocId(id);
    if (reactionsCounts[clean] !== undefined) {
      return reactionsCounts[clean];
    }
    for (const key of Object.keys(reactionsCounts)) {
      if (cleanDocId(key) === clean) {
        return reactionsCounts[key];
      }
    }
    return {
      likes: parseCount(initialCounts?.likes),
      loves: parseCount(initialCounts?.loves),
      dislikes: parseCount(initialCounts?.dislikes),
    };
  };

  const toggleLike = async (
    id: string,
    options?: {
      targetType?: LikeTargetType;
      initialCount?: number | string;
      title?: string;
      authorId?: string;
      likedBy?: string[];
      targetUrl?: string;
    }
  ): Promise<{ success: boolean; liked: boolean; newCount: number }> => {
    const activeUid = currentUserId;
    if (!activeUid) {
      window.dispatchEvent(
        new CustomEvent('open_auth_modal', {
          detail: {
            mode: 'login',
            message: 'Za všečkanje objav se morate prijaviti.',
          },
        })
      );
      return { success: false, liked: false, newCount: getLikesCount(id, options?.initialCount) };
    }

    const result = await toggleReaction(id, 'like', {
      targetType: options?.targetType,
      initialCounts: { likes: parseCount(options?.initialCount) },
      title: options?.title,
      authorId: options?.authorId,
      likedBy: options?.likedBy,
      targetUrl: options?.targetUrl,
    });

    return {
      success: result.success,
      liked: result.reaction === 'like',
      newCount: result.counts.likes,
    };
  };

  const toggleReaction = async (
    id: string,
    reaction: ReactionType,
    options?: {
      targetType?: LikeTargetType;
      initialCounts?: { likes?: number; loves?: number; dislikes?: number };
      title?: string;
      authorId?: string;
      likedBy?: string[];
      targetUrl?: string;
    }
  ): Promise<{
    success: boolean;
    reaction: ReactionType | null;
    counts: { likes: number; loves: number; dislikes: number };
  }> => {
    const activeUid = currentUserId;
    if (!activeUid) {
      window.dispatchEvent(
        new CustomEvent('open_auth_modal', {
          detail: {
            mode: 'login',
            message: 'Za reakcijo na objave se morate prijaviti.',
          },
        })
      );
      return {
        success: false,
        reaction: null,
        counts: getReactionsCounts(id, options?.initialCounts),
      };
    }

    const cleanId = cleanDocId(id);

    // Resolve authoritative previous reaction across normalized IDs, likedIds, and post likedBy array
    let previousReaction = getReaction(id);
    if (!previousReaction && isLiked(id, options?.likedBy)) {
      previousReaction = 'like';
    }

    const isTogglingOff = previousReaction === reaction;
    const nextReaction: ReactionType | null = isTogglingOff ? null : reaction;

    const initialCounts = getReactionsCounts(id, options?.initialCounts);
    const nextCounts = { ...initialCounts };

    if (previousReaction === 'like') {
      nextCounts.likes = Math.max(0, nextCounts.likes - 1);
    } else if (previousReaction === 'love') {
      nextCounts.loves = Math.max(0, nextCounts.loves - 1);
    } else if (previousReaction === 'dislike') {
      nextCounts.dislikes = Math.max(0, nextCounts.dislikes - 1);
    }

    if (nextReaction === 'like') {
      nextCounts.likes += 1;
    } else if (nextReaction === 'love') {
      nextCounts.loves += 1;
    } else if (nextReaction === 'dislike') {
      nextCounts.dislikes += 1;
    }

    // Record recent local toggle
    const now = Date.now();
    recentToggleRef.current[id] = { reaction: nextReaction, timestamp: now };
    if (cleanId) {
      recentToggleRef.current[cleanId] = { reaction: nextReaction, timestamp: now };
    }

    const applyReactionToLocalState = (
      appliedReaction: ReactionType | null,
      appliedCounts: { likes: number; loves: number; dislikes: number }
    ) => {
      setReactions((prev) => {
        const next: Record<string, ReactionType | null> = { ...prev };
        Object.keys(next).forEach((k) => {
          if (k === id || (cleanId && cleanDocId(k) === cleanId)) {
            if (appliedReaction === null) {
              delete next[k];
            } else {
              next[k] = appliedReaction;
            }
          }
        });
        if (appliedReaction !== null) {
          next[id] = appliedReaction;
          if (cleanId) next[cleanId] = appliedReaction;
        }
        return next;
      });

      setLikedIds((prev) => {
        const filtered = prev.filter((i) => i !== id && (!cleanId || cleanDocId(i) !== cleanId));
        const nextLikes =
          appliedReaction === 'like'
            ? Array.from(new Set([...filtered, id, ...(cleanId ? [cleanId] : [])]))
            : filtered;

        // Also mirror to cache immediately
        const cacheReactions: Record<string, ReactionType | null> = { ...reactions };
        if (appliedReaction === null) {
          delete cacheReactions[id];
          if (cleanId) delete cacheReactions[cleanId];
        } else {
          cacheReactions[id] = appliedReaction;
          if (cleanId) cacheReactions[cleanId] = appliedReaction;
        }
        writeUserCache(userIdentityIds, nextLikes, cacheReactions);
        return nextLikes;
      });

      setReactionsCounts((prev) => ({
        ...prev,
        [id]: appliedCounts,
        ...(cleanId ? { [cleanId]: appliedCounts } : {}),
      }));

      setCountsOverride((prev) => ({
        ...prev,
        [id]: appliedCounts.likes,
        ...(cleanId ? { [cleanId]: appliedCounts.likes } : {}),
      }));
    };

    // Optimistic update
    applyReactionToLocalState(nextReaction, nextCounts);

    let finalReaction = nextReaction;
    let finalCounts = nextCounts;

    // Persist atomically to Firestore
    try {
      const targetType = (options?.targetType || 'post') as any;
      const fsRes = await toggleItemReactionInFirestore(
        targetType,
        id,
        activeUid,
        nextReaction,
        previousReaction,
        userIdentityIds
      );

      if (fsRes.foundInFirestore) {
        finalReaction = fsRes.effectiveReaction;
        finalCounts = {
          likes: fsRes.likesCount,
          loves: fsRes.lovesCount,
          dislikes: fsRes.dislikesCount,
        };
        recentToggleRef.current[id] = { reaction: finalReaction, timestamp: Date.now() };
        if (cleanId) {
          recentToggleRef.current[cleanId] = { reaction: finalReaction, timestamp: Date.now() };
        }
        applyReactionToLocalState(finalReaction, finalCounts);
      } else {
        const delta: 1 | -1 | 0 =
          nextReaction === 'like' && previousReaction !== 'like'
            ? 1
            : previousReaction === 'like' && nextReaction !== 'like'
            ? -1
            : 0;
        if (delta !== 0) {
          const persistedCount = await adjustExternalLikeCountInFirestore({
            id,
            type: targetType,
            url: options?.targetUrl,
            delta,
          });
          finalCounts = { ...finalCounts, likes: persistedCount };
          applyReactionToLocalState(finalReaction, finalCounts);
        }
      }

      if ((finalReaction === 'like' || finalReaction === 'love') && finalReaction !== previousReaction && activeUid) {
        sendTargetAuthorNotification({
          targetAuthorId: options?.authorId,
          senderId: activeUid,
          senderName: currentUser?.name || 'Uporabnik Portalko',
          senderAvatar: currentUser?.avatar || '',
          type: 'like',
          postTitle: options?.title,
          targetId: id,
          targetType: (options?.targetType || 'post') as any,
        }).catch((e) => console.warn('[LikeContext FCM error]:', e));
      }
    } catch (err) {
      console.error('Error persisting reaction to Firestore:', err);
    }

    return {
      success: true,
      reaction: finalReaction,
      counts: finalCounts,
    };
  };

  return (
    <LikeContext.Provider
      value={{
        likedIds,
        isLiked,
        getLikesCount,
        toggleLike,
        reactions,
        getReaction,
        getReactionsCounts,
        toggleReaction,
      }}
    >
      {children}
    </LikeContext.Provider>
  );
}

export function useLikes() {
  const context = useContext(LikeContext);
  if (!context) throw new Error('useLikes must be used within LikeProvider');
  return context;
}
