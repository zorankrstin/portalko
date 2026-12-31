import React, { useState, lazy, Suspense } from 'react';
import { PenLine, Link2, Code2, Send } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { UserAvatar } from './UserAvatar';
import { PostEntryType } from '../../types';
import { detectPostEntryType } from '../../utils/postModeUtils';
import { canUserPostContentType } from '../../utils/permissionUtils';

const ComposeModal = lazy(() =>
  import('../ComposeModal').then((m) => ({ default: m.ComposeModal }))
);

interface QuickComposeBarProps {
  defaultType?: 'post' | 'ad' | 'event' | 'deal';
  placeholder?: string;
  showCategoryPills?: boolean;
  onPostCreated?: () => void;
}

const CATEGORY_LABEL: Record<'post' | 'ad' | 'event' | 'deal', string> = {
  ad: 'Mali oglas',
  event: 'Dogodek',
  post: 'Blog',
  deal: 'Akcija',
};

export const QuickComposeBar: React.FC<QuickComposeBarProps> = ({
  defaultType = 'ad',
  placeholder,
  showCategoryPills = false,
  onPostCreated,
}) => {
  const { currentUser } = useAuth();
  const role = currentUser?.role || 'guest';

  const [selectedType, setSelectedType] = useState<'post' | 'ad' | 'event' | 'deal' | null>(() =>
    showCategoryPills ? null : defaultType
  );
  const [draftInput, setDraftInput] = useState('');
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [launchMode, setLaunchMode] = useState<PostEntryType>('original');
  const [launchValue, setLaunchValue] = useState('');

  React.useEffect(() => {
    setSelectedType(showCategoryPills ? null : defaultType);
  }, [defaultType, showCategoryPills]);

  const effectiveType = selectedType ?? defaultType;

  const canPostSelected =
    role === 'guest' ? true : canUserPostContentType(role, effectiveType, currentUser);

  const openWithMode = (mode: PostEntryType, value?: string) => {
    setLaunchMode(mode);
    setLaunchValue((value ?? draftInput).trim());
    setIsComposeOpen(true);
  };

  const handleSubmitDraft = (e?: React.FormEvent) => {
    e?.preventDefault();
    const detected = detectPostEntryType(draftInput);
    openWithMode(detected, draftInput);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text').trim();
    const detected = detectPostEntryType(pasted);
    if (detected === 'url' || detected === 'embed') {
      e.preventDefault();
      setDraftInput(pasted);
      openWithMode(detected, pasted);
    }
  };

  const resolvedPlaceholder =
    placeholder ||
    (effectiveType === 'deal'
      ? 'Delite akcijo, povezavo ali video…'
      : effectiveType === 'event'
      ? 'Objavite dogodek ali prilepite povezavo…'
      : effectiveType === 'post'
      ? 'Napišite objavo, delite članek ali vdelajte video…'
      : 'Objavite mali oglas ali prilepite povezavo…');

  return (
    <>
      <div className="px-3 sm:px-4 py-3 border-b border-outline-variant/80 bg-white">
        <div className="flex items-start gap-3">
          <div className="shrink-0 pt-0.5">
            <UserAvatar
              src={currentUser?.avatar}
              name={currentUser?.name || 'Gost'}
              userId={currentUser?.id}
              role={currentUser?.role}
              size="md"
              className="w-10 h-10"
            />
          </div>

          <div className="flex-1 min-w-0">
            {showCategoryPills && (
              <div className="flex items-center gap-1.5 mb-2 overflow-x-auto no-scrollbar">
                {(['ad', 'event', 'post', 'deal'] as const).map((cat) => {
                  const allowed =
                    role === 'guest' || canUserPostContentType(role, cat, currentUser);
                  const active = selectedType === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      disabled={!allowed}
                      onClick={() => setSelectedType(cat)}
                      title={
                        !allowed
                          ? 'Za to kategorijo potrebujete preverjen račun.'
                          : CATEGORY_LABEL[cat]
                      }
                      className={`px-2.5 py-1 rounded-full text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-on-surface text-white'
                          : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      {CATEGORY_LABEL[cat]}
                    </button>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleSubmitDraft} className="flex items-center gap-2">
              <input
                type="text"
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onPaste={handlePaste}
                placeholder={resolvedPlaceholder}
                aria-label={resolvedPlaceholder}
                className="flex-1 min-w-0 bg-transparent py-1.5 text-[15px] text-on-surface placeholder:text-outline focus:outline-none"
              />
              {draftInput.trim() && (
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-full bg-primary hover:bg-primary-container text-white text-[13px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Nadaljuj</span>
                </button>
              )}
            </form>

            <div className="mt-2.5 pt-2.5 border-t border-outline-variant/60 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => openWithMode('original')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <PenLine className="w-3.5 h-3.5" />
                  <span>Originalna</span>
                </button>
                <button
                  type="button"
                  onClick={() => openWithMode('url')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Povezava (URL)</span>
                </button>
                <button
                  type="button"
                  onClick={() => openWithMode('embed')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[12px] font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Embed</span>
                </button>
              </div>

              <button
                type="button"
                disabled={!canPostSelected}
                onClick={() => openWithMode(detectPostEntryType(draftInput))}
                className="px-4 py-1.5 rounded-full bg-primary hover:bg-primary-container text-white text-[13px] font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
              >
                Objavi
              </button>
            </div>
          </div>
        </div>
      </div>

      {isComposeOpen && (
        <Suspense fallback={null}>
          <ComposeModal
            isOpen={isComposeOpen}
            onClose={() => {
              setIsComposeOpen(false);
              setDraftInput('');
            }}
            initialType={effectiveType}
            initialMode={launchMode}
            initialInputValue={launchValue}
            onPostCreated={onPostCreated}
          />
        </Suspense>
      )}
    </>
  );
};
