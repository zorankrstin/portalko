import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  MessageSquare, 
  Send, 
  Trash2, 
  CornerDownRight, 
  ThumbsUp, 
  ThumbsDown,
  Sparkles, 
  Smile, 
  X, 
  User, 
  ShieldCheck, 
  Clock, 
  CheckCircle2, 
  Loader2, 
  AlertCircle,
  LogIn,
  SlidersHorizontal,
  ArrowUpDown,
  Award,
  TrendingUp
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { 
  FirestoreComment, 
  subscribeToPostComments, 
  addCommentToFirestore, 
  deleteCommentFromFirestore,
  voteCommentInFirestore
} from '../../services/firestoreService';
import { ReportButton } from '../ReportButton';
import { LoginModal } from '../LoginModal';
import { AuthorProfileTarget, PostDetailType, ViewMode } from '../../types';
import { UserAvatar } from './UserAvatar';
import { isDummyAvatar } from '../../utils/avatarUtils';
import { formatSlovenianDate, formatRelativeTime } from '../../utils/dateUtils';
import { scrollToPageTop } from '../../utils/scrollUtils';
import { VerifiedBadge } from './VerifiedBadge';
import { isUserVerified } from '../../utils/userVerificationUtils';
import { sendTargetAuthorNotification } from '../../services/fcmService';

export type CommentVoteType = 'up' | 'down';

export interface LocalCommentVoteMap {
  [commentId: string]: CommentVoteType;
}

export interface CommentSectionProps {
  targetId: string;
  targetType: PostDetailType;
  targetTitle: string;
  targetAuthorId?: string;
  allowVoting?: boolean;
  onVoteComment?: (commentId: string, voteType: CommentVoteType) => void;
  onAuthorClick?: (author: AuthorProfileTarget) => void;
  onViewChange?: (view: ViewMode) => void;
  className?: string;
}

export interface LocalCommentLikeMap {
  [commentId: string]: boolean;
}

const QUICK_EMOJIS = ['👍', '❤️', '👏', '🔥', '🎉', '💡', '👌', '🙌'];

const getGuestVoterId = (): string => {
  try {
    let gid = localStorage.getItem('portalko_guest_voter_id');
    if (!gid) {
      gid = 'guest_' + Math.random().toString(36).substring(2, 11);
      localStorage.setItem('portalko_guest_voter_id', gid);
    }
    return gid;
  } catch {
    return 'guest_anon';
  }
};

export const CommentSection: React.FC<CommentSectionProps> = ({
  targetId,
  targetType,
  targetTitle,
  targetAuthorId,
  allowVoting = true,
  onVoteComment,
  onAuthorClick,
  onViewChange,
  className = '',
}) => {
  const { currentUser, users } = useAuth();
  const [comments, setComments] = useState<FirestoreComment[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [newCommentText, setNewCommentText] = useState('');
  const [customGuestName, setCustomGuestName] = useState('');
  const [replyTo, setReplyTo] = useState<FirestoreComment | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState<'top' | 'newest' | 'oldest'>('top');
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [commentVotes, setCommentVotes] = useState<LocalCommentVoteMap>(() => {
    try {
      const saved = localStorage.getItem('portalko_comment_votes');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [likedComments, setLikedComments] = useState<LocalCommentLikeMap>(() => {
    try {
      const saved = localStorage.getItem('portalko_liked_comments');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Real-time comments subscription from Firestore
  useEffect(() => {
    setIsLoading(true);
    const unsub = subscribeToPostComments(targetId, (firestoreComments) => {
      // Also check if there are locally stored comments for this specific item as fallback/merge
      let localFallback: FirestoreComment[] = [];
      try {
        const storageKey = `portalko_comments_${targetType}_${targetId}`;
        const saved = localStorage.getItem(storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          localFallback = parsed.map((p: any) => ({
            id: p.id || `local-${Date.now()}`,
            targetId,
            targetType,
            authorName: p.author || p.authorName || 'Uporabnik',
            authorAvatar: p.authorAvatar,
            authorRole: p.authorRole,
            content: p.content,
            createdAt: p.createdAt || p.date || new Date().toISOString(),
            upvotes: p.upvotes || 0,
            downvotes: p.downvotes || 0,
            score: p.score || 0,
            voters: p.voters || {},
          }));
        }
      } catch {
        // ignore
      }

      // Merge firestore and local fallback, removing duplicates
      const seen = new Set<string>();
      const combined: FirestoreComment[] = [];

      firestoreComments.forEach(c => {
        if (!seen.has(c.id)) {
          seen.add(c.id);
          combined.push(c);
        }
      });

      localFallback.forEach(c => {
        if (!seen.has(c.id) && !combined.some(item => item.content === c.content && item.authorName === c.authorName)) {
          seen.add(c.id);
          combined.push(c);
        }
      });

      setComments(combined);
      setIsLoading(false);
    });

    return () => {
      unsub();
    };
  }, [targetId, targetType]);

  // Handle comment upvote or downvote
  const handleVoteComment = async (commentId: string, voteType: CommentVoteType) => {
    const voterId = currentUser?.id || getGuestVoterId();
    const currentVote = commentVotes[commentId] || null;
    const nextVote: CommentVoteType | null = currentVote === voteType ? null : voteType;

    // 1. Update active user votes state & localStorage
    setCommentVotes(prev => {
      const next = { ...prev };
      if (nextVote) {
        next[commentId] = nextVote;
      } else {
        delete next[commentId];
      }
      try {
        localStorage.setItem('portalko_comment_votes', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });

    // 2. Optimistically update comment score in state
    setComments(prev => prev.map(c => {
      if (c.id !== commentId) return c;
      let up = c.upvotes || 0;
      let down = c.downvotes || 0;
      const voters = { ...(c.voters || {}) };

      // Revert previous vote if any
      if (currentVote === 'up') up = Math.max(0, up - 1);
      if (currentVote === 'down') down = Math.max(0, down - 1);

      // Apply new vote
      if (nextVote === 'up') {
        up++;
        voters[voterId] = 'up';
      } else if (nextVote === 'down') {
        down++;
        voters[voterId] = 'down';
      } else {
        delete voters[voterId];
      }

      const score = up - down;
      return {
        ...c,
        upvotes: up,
        downvotes: down,
        score,
        voters,
      };
    }));

    // 3. Keep localStorage fallback in sync
    try {
      const storageKey = `portalko_comments_${targetType}_${targetId}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const updated = parsed.map((item: any) => {
          if (item.id === commentId) {
            let up = item.upvotes || 0;
            let down = item.downvotes || 0;
            if (currentVote === 'up') up = Math.max(0, up - 1);
            if (currentVote === 'down') down = Math.max(0, down - 1);
            if (nextVote === 'up') up++;
            if (nextVote === 'down') down++;
            return {
              ...item,
              upvotes: up,
              downvotes: down,
              score: up - down,
            };
          }
          return item;
        });
        localStorage.setItem(storageKey, JSON.stringify(updated));
      }
    } catch {
      // ignore
    }

    // 4. Show user feedback toast
    if (nextVote === 'up') {
      setFeedbackMsg({ text: 'Glas ZA oddan (+1). Hvala za izpostavitev koristnega prispevka!', type: 'success' });
    } else if (nextVote === 'down') {
      setFeedbackMsg({ text: 'Glas PROTI zabeležen (-1).', type: 'success' });
    } else {
      setFeedbackMsg({ text: 'Vaš glas je bil preklican.', type: 'success' });
    }
    setTimeout(() => setFeedbackMsg(null), 2500);

    // 5. Fire optional callback
    onVoteComment?.(commentId, voteType);

    // 6. Persist to Firestore
    try {
      await voteCommentInFirestore(commentId, voterId, voteType);
    } catch (err) {
      console.warn('Firestore comment vote sync error:', err);
    }
  };

  // Handle comment simple like toggle fallback
  const handleToggleLikeComment = (commentId: string) => {
    setLikedComments(prev => {
      const isLiked = Boolean(prev[commentId]);
      const next = { ...prev, [commentId]: !isLiked };
      try {
        localStorage.setItem('portalko_liked_comments', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Submit comment handler
  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanContent = newCommentText.trim();
    if (!cleanContent) return;

    setIsSubmitting(true);
    setFeedbackMsg(null);

    const authorName = currentUser?.name || customGuestName.trim() || 'Gost Portalko';
    const authorAvatar = (currentUser?.avatar && !isDummyAvatar(currentUser.avatar)) ? currentUser.avatar : '';
    const authorRole = currentUser?.role === 'superadmin' ? 'Superadmin' :
                       currentUser?.role === 'admin' ? 'Administrator' :
                       currentUser?.role === 'verified' ? 'Preverjen uporabnik' :
                       currentUser?.role === 'registered' ? 'Registriran član' : 'Gost';

    let finalContent = cleanContent;
    if (replyTo) {
      finalContent = `@${replyTo.authorName}: ${cleanContent}`;
    }

    try {
      // 1. Add to Firestore
      const newCommentId = await addCommentToFirestore({
        targetId,
        targetType,
        authorId: currentUser?.id,
        authorName,
        authorAvatar,
        authorRole,
        content: finalContent,
      });

      // 2. Also keep local storage mirror
      try {
        const storageKey = `portalko_comments_${targetType}_${targetId}`;
        const localObj = {
          id: newCommentId || `comment-${Date.now()}`,
          author: authorName,
          authorAvatar,
          authorRole,
          date: 'Pravkar',
          createdAt: new Date().toISOString(),
          content: finalContent,
        };
        const existingStr = localStorage.getItem(storageKey);
        const existingArr = existingStr ? JSON.parse(existingStr) : [];
        localStorage.setItem(storageKey, JSON.stringify([...existingArr, localObj]));
      } catch {
        // ignore
      }

      // Save replyTo reference before resetting state
      const currentReplyTarget = replyTo;
      setNewCommentText('');
      setReplyTo(null);
      setFeedbackMsg({ text: 'Komentar je bil uspešno objavljen!', type: 'success' });
      setTimeout(() => setFeedbackMsg(null), 3500);

      // 1. Notify the author of the comment being replied to
      if (currentReplyTarget) {
        const repliedUser = currentReplyTarget.authorId 
          ? users.find(u => u.id === currentReplyTarget.authorId)
          : users.find(u => u.name.toLowerCase() === currentReplyTarget.authorName.toLowerCase());
        const repliedAuthorId = currentReplyTarget.authorId || repliedUser?.id;

        if (repliedAuthorId && (!currentUser?.id || currentUser.id !== repliedAuthorId)) {
          sendTargetAuthorNotification({
            targetAuthorId: repliedAuthorId,
            senderId: currentUser?.id,
            senderName: authorName,
            senderAvatar: authorAvatar,
            type: 'reply',
            postTitle: targetTitle,
            targetId,
            targetType,
            commentSnippet: cleanContent.slice(0, 120),
          }).catch((e) => console.warn('[FCM reply notify error]:', e));
        }

        // 2. Also notify the post author if they are different from the replied author
        if ((!targetAuthorId || targetAuthorId !== repliedAuthorId) && (!currentUser?.id || currentUser.id !== targetAuthorId)) {
          sendTargetAuthorNotification({
            targetAuthorId,
            senderId: currentUser?.id,
            senderName: authorName,
            senderAvatar: authorAvatar,
            type: 'comment',
            postTitle: targetTitle,
            targetId,
            targetType,
            commentSnippet: cleanContent.slice(0, 120),
          }).catch((e) => console.warn('[FCM post author comment notify error]:', e));
        }
      } else {
        // Direct comment on post - notify the author of the post
        if (!targetAuthorId || !currentUser?.id || currentUser.id !== targetAuthorId) {
          sendTargetAuthorNotification({
            targetAuthorId,
            senderId: currentUser?.id,
            senderName: authorName,
            senderAvatar: authorAvatar,
            type: 'comment',
            postTitle: targetTitle,
            targetId,
            targetType,
            commentSnippet: cleanContent.slice(0, 120),
          }).catch((e) => console.warn('[FCM post comment notify error]:', e));
        }
      }
    } catch (err: any) {
      console.error('Error adding comment to Firestore:', err);
      // Local fallback on network error
      const localId = `local-${Date.now()}`;
      const fallbackComment: FirestoreComment = {
        id: localId,
        targetId,
        targetType,
        authorId: currentUser?.id,
        authorName,
        authorAvatar,
        authorRole,
        content: finalContent,
        createdAt: new Date().toISOString(),
      };
      setComments(prev => [...prev, fallbackComment]);
      setNewCommentText('');
      setReplyTo(null);
      setFeedbackMsg({ text: 'Komentar je shranjen lokalno.', type: 'success' });
      setTimeout(() => setFeedbackMsg(null), 3000);

      if (!targetAuthorId || !currentUser?.id || currentUser.id !== targetAuthorId) {
        sendTargetAuthorNotification({
          targetAuthorId,
          senderId: currentUser?.id,
          senderName: authorName,
          senderAvatar: authorAvatar,
          type: 'comment',
          postTitle: targetTitle,
          targetId,
          targetType,
          commentSnippet: cleanContent.slice(0, 100),
        }).catch((e) => console.warn('[FCM comment notify error]:', e));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Delete comment handler
  const handleDeleteComment = async (commentId: string) => {
    if (!window.confirm('Ali ste prepričani, da želite izbrisati ta komentar?')) return;

    try {
      await deleteCommentFromFirestore(commentId, targetId, targetType);
      
      // Update local state and local storage
      setComments(prev => prev.filter(c => c.id !== commentId));
      try {
        const storageKey = `portalko_comments_${targetType}_${targetId}`;
        const existingStr = localStorage.getItem(storageKey);
        if (existingStr) {
          const parsed = JSON.parse(existingStr);
          const updated = parsed.filter((c: any) => c.id !== commentId);
          localStorage.setItem(storageKey, JSON.stringify(updated));
        }
      } catch {
        // ignore
      }

      setFeedbackMsg({ text: 'Komentar je bil izbrisan.', type: 'success' });
      setTimeout(() => setFeedbackMsg(null), 3000);
    } catch (err: any) {
      console.error('Error deleting comment:', err);
      setComments(prev => prev.filter(c => c.id !== commentId));
    }
  };

  // Quick emoji insertion
  const handleInsertEmoji = (emoji: string) => {
    setNewCommentText(prev => `${prev} ${emoji} `.replace(/\s+/g, ' '));
    textareaRef.current?.focus();
  };

  // Top most helpful comment id (with positive score)
  const topCommentId = useMemo(() => {
    if (comments.length === 0) return null;
    let highestScore = 0;
    let bestId: string | null = null;
    for (const c of comments) {
      const score = c.score ?? ((c.upvotes || 0) - (c.downvotes || 0));
      if (score > highestScore && score >= 1) {
        highestScore = score;
        bestId = c.id;
      }
    }
    return bestId;
  }, [comments]);

  // Sorted comments: by top helpfulness, newest or oldest
  const sortedComments = useMemo(() => {
    const list = [...comments];
    list.sort((a, b) => {
      if (sortOrder === 'top') {
        const scoreA = a.score ?? ((a.upvotes || 0) - (a.downvotes || 0));
        const scoreB = b.score ?? ((b.upvotes || 0) - (b.downvotes || 0));
        if (scoreB !== scoreA) {
          return scoreB - scoreA;
        }
        const timeA = new Date(a.createdAt).getTime() || 0;
        const timeB = new Date(b.createdAt).getTime() || 0;
        return timeB - timeA;
      }
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
    });
    return list;
  }, [comments, sortOrder]);

  const formatCommentDate = (dateStr: string) => {
    if (!dateStr) return 'Nedavno';
    try {
      const date = new Date(dateStr);
      if (isNaN(date.getTime())) return dateStr;
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      if (diffMs < 60 * 1000) return 'Pravkar';
      if (diffMs < 24 * 60 * 60 * 1000) {
        return formatRelativeTime(date.getTime());
      }
      return formatSlovenianDate(dateStr) || date.toLocaleDateString('sl-SI', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <section 
      id="discussion-comments-section"
      className={`bg-surface-container-lowest rounded-2xl p-4 sm:p-6 border border-surface-container/60 shadow-sm flex flex-col gap-5 ${className}`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-surface-container-low pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-headline-md text-base sm:text-lg font-bold text-on-surface flex items-center gap-2">
              <span>Vprašanja & komentarji</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
                {comments.length}
              </span>
            </h3>
            <p className="text-xs text-on-surface-variant">
              Delite svoje mnenje, postavite vprašanje avtorju ali sodelujte v pogovoru
            </p>
          </div>
        </div>

        {/* Sort Controls & Info */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          {comments.length > 1 && (
            <div className="flex items-center gap-1 bg-surface-container-low p-1 rounded-xl border border-surface-container/70 text-xs">
              <button
                type="button"
                onClick={() => setSortOrder('top')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  sortOrder === 'top'
                    ? 'bg-surface-container-lowest text-amber-700 dark:text-amber-300 shadow-2xs font-bold ring-1 ring-amber-500/30'
                    : 'text-outline hover:text-on-surface'
                }`}
                title="Prikaži najbolj koristne in najbolje ocenjene prispevke na vrhu"
              >
                <Award className="w-3.5 h-3.5 text-amber-500" />
                <span>Najbolj koristni</span>
              </button>
              <button
                type="button"
                onClick={() => setSortOrder('newest')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                  sortOrder === 'newest'
                    ? 'bg-surface-container-lowest text-primary shadow-2xs font-bold'
                    : 'text-outline hover:text-on-surface'
                }`}
                title="Prikaži najnovejše komentarje na vrhu"
              >
                Najnovejši
              </button>
              <button
                type="button"
                onClick={() => setSortOrder('oldest')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                  sortOrder === 'oldest'
                    ? 'bg-surface-container-lowest text-primary shadow-2xs font-bold'
                    : 'text-outline hover:text-on-surface'
                }`}
                title="Prikaži najstarejše komentarje po kronološkem vrstnem redu"
              >
                Kronološko
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Alert Feedback Banner */}
      {feedbackMsg && (
        <div className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 animate-in fade-in duration-200 ${
          feedbackMsg.type === 'success' 
            ? 'bg-secondary/10 border border-secondary/20 text-secondary' 
            : 'bg-error/10 border border-error/20 text-error'
        }`}>
          {feedbackMsg.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedbackMsg.text}</span>
        </div>
      )}

      {/* Submit Comment Form */}
      <form onSubmit={handleSubmitComment} className="flex flex-col gap-3 bg-surface-container-low/60 p-3.5 sm:p-4 rounded-2xl border border-surface-container/80 shadow-2xs">
        {/* Reply to badge */}
        {replyTo && (
          <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-primary/10 border border-primary/20 text-xs text-primary font-medium animate-in fade-in duration-150">
            <div className="flex items-center gap-1.5 truncate">
              <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
              <span>Odgovor uporabniku: <strong>@{replyTo.authorName}</strong></span>
              <span className="text-outline truncate italic max-w-xs">"{replyTo.content.substring(0, 40)}..."</span>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="p-1 rounded-lg hover:bg-primary/20 text-primary transition-colors cursor-pointer"
              aria-label="Prekliči odgovor"
              title="Prekliči odgovor"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex items-center justify-between">
          <label htmlFor="comment-textarea" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
            <span>Zapišite vprašanje ali mnenje</span>
          </label>
          {/* Quick emoji reaction helpers */}
          <div className="hidden sm:flex items-center gap-1">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleInsertEmoji(emoji)}
                className="w-7 h-7 rounded-lg hover:bg-surface-container text-xs flex items-center justify-center transition-transform hover:scale-110 cursor-pointer"
                title={`Vstavi ${emoji}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <textarea
            id="comment-textarea"
            ref={textareaRef}
            value={newCommentText}
            onChange={(e) => setNewCommentText(e.target.value)}
            placeholder={replyTo ? `Odgovorite uporabniku @${replyTo.authorName}...` : "Napišite komentar, vprašanje za avtorja ali delite svoje izkušnje..."}
            rows={3}
            maxLength={600}
            className="w-full p-3 rounded-xl bg-surface-container-lowest border border-surface-container focus:border-primary focus:ring-1 focus:ring-primary/40 focus:outline-none text-xs sm:text-sm text-on-surface font-body-sm resize-none transition-all placeholder:text-outline"
          />
          {newCommentText.length > 0 && (
            <span className="absolute bottom-2.5 right-3 text-[10px] text-outline">
              {newCommentText.length}/600
            </span>
          )}
        </div>

        {/* User Identity Info & Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <div className="flex items-center gap-2 flex-wrap">
            {currentUser ? (
              <div className="flex items-center gap-2 text-xs text-on-surface">
                <UserAvatar
                  src={currentUser.avatar}
                  name={currentUser.name}
                  userId={currentUser.id}
                  role={currentUser.role}
                  size="xs"
                  className="w-5 h-5 ring-1 ring-primary/20"
                />
                <span className="font-semibold text-primary">{currentUser.name}</span>
                {isUserVerified(currentUser) && (
                  <VerifiedBadge size="xs" />
                )}
                {currentUser.role && currentUser.role !== 'registered' && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded bg-primary/10 text-primary font-bold">
                    {currentUser.role === 'superadmin' ? 'Superadmin' : currentUser.role === 'admin' ? 'Admin' : 'Preverjen'}
                  </span>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  value={customGuestName}
                  onChange={(e) => setCustomGuestName(e.target.value)}
                  placeholder="Vaše ime (neobvezno)"
                  aria-label="Ime gosta (neobvezno)"
                  maxLength={30}
                  className="px-2.5 py-1 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:outline-none focus:border-primary w-36 sm:w-44 placeholder:text-outline"
                />
                <button
                  type="button"
                  onClick={() => setIsLoginModalOpen(true)}
                  className="text-xs text-primary font-bold hover:underline flex items-center gap-1 cursor-pointer"
                  title="Prijavite se za objavo s profilom"
                >
                  <LogIn className="w-3 h-3" />
                  <span>Prijava</span>
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 justify-end">
            {replyTo && (
              <button
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  setNewCommentText('');
                }}
                className="px-3 py-1.5 rounded-xl hover:bg-surface-container text-outline hover:text-on-surface text-xs font-semibold transition-colors cursor-pointer"
              >
                Prekliči
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting || !newCommentText.trim()}
              className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-bold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50 cursor-pointer shadow-xs"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Objavljam...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Objavi komentar</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Comments List */}
      <div className="flex flex-col divide-y divide-surface-container-low/80">
        {isLoading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-outline">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Nalagam komentarje...</span>
          </div>
        ) : sortedComments.length === 0 ? (
          <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2.5">
            <div className="w-12 h-12 rounded-2xl bg-surface-container flex items-center justify-center text-outline">
              <MessageSquare className="w-6 h-6 opacity-60" />
            </div>
            <div>
              <p className="text-sm font-bold text-on-surface">Ni še objavljenih komentarjev</p>
              <p className="text-xs text-on-surface-variant max-w-sm mt-0.5">
                Bodite prvi, ki boste postavili vprašanje ali delili svoje mnenje o tej objavi.
              </p>
            </div>
          </div>
        ) : (
          sortedComments.map((comment, idx) => {
            const isAuthorOfComment = Boolean(currentUser && (
              (comment.authorId && currentUser.id === comment.authorId) ||
              (!comment.authorId && currentUser.name?.toLowerCase().trim() === comment.authorName?.toLowerCase().trim())
            ));

            const isAdmin = Boolean(currentUser && (currentUser.role === 'admin' || currentUser.role === 'superadmin'));
            const canDelete = isAuthorOfComment || isAdmin;
            const isTopComment = Boolean(topCommentId && comment.id === topCommentId);
            const score = comment.score ?? ((comment.upvotes || 0) - (comment.downvotes || 0));
            const userVote = commentVotes[comment.id] || null;

            return (
              <div 
                key={`comment-${comment.id}-${idx}`} 
                id={`comment-${comment.id}`}
                className={`py-4 first:pt-1 last:pb-1 flex items-start gap-3 group transition-all duration-200 ${
                  isTopComment
                    ? 'bg-gradient-to-r from-amber-500/[0.06] via-amber-500/[0.02] to-transparent border-l-2 border-l-amber-500 pl-3.5 pr-2 rounded-r-2xl my-1 shadow-2xs'
                    : score >= 3
                    ? 'bg-gradient-to-r from-emerald-500/[0.04] to-transparent border-l-2 border-l-emerald-500/60 pl-3 rounded-r-xl'
                    : ''
                }`}
              >
                {/* Avatar */}
                <button
                  type="button"
                  onClick={() => {
                    if (onAuthorClick) {
                      onAuthorClick({
                        id: comment.authorId,
                        name: comment.authorName,
                        avatar: comment.authorAvatar,
                        role: comment.authorRole,
                        fromPostTarget: { type: targetType, id: targetId }
                      });
                    } else if (onViewChange) {
                      onViewChange('profile');
                    }
                    scrollToPageTop();
                  }}
                  className="shrink-0 cursor-pointer hover:opacity-85 transition-opacity"
                  aria-label={`Profil uporabnika: ${comment.authorName}`}
                  title={`Profil uporabnika: ${comment.authorName}`}
                >
                  <UserAvatar
                    src={comment.authorAvatar}
                    name={comment.authorName}
                    userId={comment.authorId}
                    role={comment.authorRole}
                    size="sm"
                    className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 ring-1 ring-black/5 shadow-2xs"
                  />
                </button>

                {/* Comment Body */}
                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      {(() => {
                        const isCommentAuthorVerified = isUserVerified({
                          role: comment.authorRole,
                          userId: comment.authorId,
                          name: comment.authorName,
                          users,
                        });
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              if (onAuthorClick) {
                                onAuthorClick({
                                  id: comment.authorId,
                                  name: comment.authorName,
                                  avatar: comment.authorAvatar,
                                  role: comment.authorRole,
                                  fromPostTarget: { type: targetType, id: targetId }
                                });
                              } else if (onViewChange) {
                                onViewChange('profile');
                              }
                              scrollToPageTop();
                            }}
                            className="font-bold text-xs sm:text-sm text-on-surface hover:text-primary hover:underline text-left cursor-pointer transition-colors inline-flex items-center gap-1"
                            title={`Ogled profila: ${comment.authorName}`}
                          >
                            <span>{comment.authorName}</span>
                            {isCommentAuthorVerified && (
                              <VerifiedBadge size="xs" />
                            )}
                          </button>
                        );
                      })()}

                      {comment.authorRole && (
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          comment.authorRole === 'Superadmin' || comment.authorRole === 'Administrator'
                            ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20'
                            : comment.authorRole === 'Preverjen uporabnik'
                            ? 'bg-primary/10 text-primary border border-primary/20'
                            : 'bg-surface-container text-outline'
                        }`}>
                          {comment.authorRole}
                        </span>
                      )}

                      {/* Top helpful badge highlight */}
                      {isTopComment && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 text-[10px] font-bold tracking-tight shadow-2xs">
                          <Award className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          <span>Najbolj koristen prispevek</span>
                        </span>
                      )}

                      {!isTopComment && score >= 3 && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 text-[10px] font-semibold">
                          <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                          <span>Koristno ({score > 0 ? `+${score}` : score})</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[11px] text-outline" title={comment.createdAt}>
                        {formatCommentDate(comment.createdAt)}
                      </span>

                      <ReportButton
                        targetId={comment.id}
                        targetType="comment"
                        targetTitle={`Komentar (${comment.authorName}): "${comment.content.substring(0, 40)}..."`}
                        targetAuthor={comment.authorName}
                        size="sm"
                        className="p-1 rounded text-outline hover:text-error hover:bg-surface-container transition-colors cursor-pointer"
                      />

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => handleDeleteComment(comment.id)}
                          aria-label={`Izbriši komentar uporabnika ${comment.authorName}`}
                          title="Izbriši komentar"
                          className="p-1 rounded text-outline hover:text-error hover:bg-surface-container transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Comment Text */}
                  <div className="text-xs sm:text-sm text-on-surface-variant leading-relaxed break-words whitespace-pre-line">
                    {comment.content.startsWith('@') ? (
                      <span>
                        <strong className="text-primary font-bold">{comment.content.split(':')[0]}: </strong>
                        {comment.content.substring(comment.content.indexOf(':') + 1)}
                      </span>
                    ) : (
                      comment.content
                    )}
                  </div>

                  {/* Comment Actions: Upvote/Downvote, Net Score, Reply */}
                  <div className="flex items-center gap-3 pt-1 text-xs flex-wrap">
                    {/* Voting System */}
                    {allowVoting && (
                      <div className="inline-flex items-center gap-0.5 bg-surface-container-low p-0.5 rounded-xl border border-surface-container/70 shadow-2xs">
                        {/* Up-vote button */}
                        <button
                          type="button"
                          onClick={() => handleVoteComment(comment.id, 'up')}
                          aria-label={`Glasuj ZA komentar uporabnika ${comment.authorName}`}
                          title="Koristen prispevek (Glasuj ZA)"
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                            userVote === 'up'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold border border-emerald-500/30 shadow-2xs'
                              : 'text-outline hover:text-emerald-600 hover:bg-surface-container-lowest'
                          }`}
                        >
                          <ThumbsUp className={`w-3.5 h-3.5 transition-transform ${userVote === 'up' ? 'fill-current scale-110' : ''}`} />
                          <span className="text-[11px] font-semibold">
                            {comment.upvotes && comment.upvotes > 0 ? comment.upvotes : ''}
                          </span>
                        </button>

                        {/* Net score display */}
                        <span 
                          className={`min-w-6 text-center px-1.5 py-0.5 text-[11px] font-bold rounded-md ${
                            score > 0 
                              ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/10' 
                              : score < 0 
                              ? 'text-rose-700 dark:text-rose-400 bg-rose-500/10' 
                              : 'text-outline'
                          }`}
                          title={`Ocena koristnosti: ${score} (${comment.upvotes || 0} ZA, ${comment.downvotes || 0} PROTI)`}
                        >
                          {score > 0 ? `+${score}` : score}
                        </span>

                        {/* Down-vote button */}
                        <button
                          type="button"
                          onClick={() => handleVoteComment(comment.id, 'down')}
                          aria-label={`Glasuj PROTI komentarju uporabnika ${comment.authorName}`}
                          title="Manj koristen prispevek (Glasuj PROTI)"
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                            userVote === 'down'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 font-bold border border-rose-500/30 shadow-2xs'
                              : 'text-outline hover:text-rose-600 hover:bg-surface-container-lowest'
                          }`}
                        >
                          <ThumbsDown className={`w-3.5 h-3.5 transition-transform ${userVote === 'down' ? 'fill-current scale-110' : ''}`} />
                          <span className="text-[11px] font-semibold">
                            {comment.downvotes && comment.downvotes > 0 ? comment.downvotes : ''}
                          </span>
                        </button>
                      </div>
                    )}

                    {/* Reply button */}
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(comment);
                        textareaRef.current?.focus();
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-outline hover:text-primary hover:bg-surface-container-low transition-colors cursor-pointer"
                      title={`Odgovori uporabniku ${comment.authorName}`}
                    >
                      <CornerDownRight className="w-3.5 h-3.5" />
                      <span>Odgovori</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Login Modal for Guests */}
      <LoginModal 
        isOpen={isLoginModalOpen} 
        onClose={() => setIsLoginModalOpen(false)} 
        initialMode="login" 
      />
    </section>
  );
};
