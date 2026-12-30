import React, { useState, useRef } from 'react';
import {
  Globe,
  Link2,
  Loader2,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
} from 'lucide-react';
import {
  ExternalEmbedMetadata,
  fetchExternalEmbedUrl,
} from '../../services/externalEmbedService';
import { ResilientEmbedImage } from './EmbedThumbnailPlaceholder';

export type ExternalEmbedModeLabel = 'ad' | 'deal' | 'event' | 'post';

interface ExternalEmbedFetcherBoxProps {
  modeLabel: ExternalEmbedModeLabel;
  externalUrl?: string;
  sourceName?: string;
  sourceDomain?: string;
  sourceFavicon?: string;
  isExternalEmbed?: boolean;
  autoFetchInitialUrl?: boolean;
  onFetched: (meta: ExternalEmbedMetadata) => void;
  onClearExternal: () => void;
}

const MODE_COPY: Record<
  ExternalEmbedModeLabel,
  { heading: string; desc: string; aria: string; placeholder: string }
> = {
  ad: {
    heading: 'Deli mali oglas s povezave',
    desc: 'Prilepite URL oglasa – samodejno pridobimo naslov, opis, sliko, ceno in vir.',
    aria: 'Povezava zunanjega malega oglasa',
    placeholder: 'https://www.bolha.com/... ali https://www.avto.net/...',
  },
  deal: {
    heading: 'Deli akcijo ali ugodnost s povezave',
    desc: 'Prilepite URL izdelka ali akcije – samodejno pridobimo naslov, opis, ceno in sliko.',
    aria: 'Povezava zunanje ugodnosti',
    placeholder: 'https://www.mimovrste.com/... ali https://www.bigbang.si/...',
  },
  event: {
    heading: 'Deli dogodek s povezave',
    desc: 'Prilepite URL dogodka ali vstopnic – samodejno pridobimo naslov, opis in naslovno sliko.',
    aria: 'Povezava zunanjega dogodka',
    placeholder: 'https://www.eventim.si/... ali spletna stran dogodka',
  },
  post: {
    heading: 'Deli članek ali povezavo (URL)',
    desc: 'Prilepite katerokoli spletno povezavo – samodejno ustvarimo čist predogled z naslovom in sliko.',
    aria: 'Povezava do članka ali spletne strani',
    placeholder: 'https://primer.si/clanek-ali-blog',
  },
};

export const ExternalEmbedFetcherBox: React.FC<ExternalEmbedFetcherBoxProps> = ({
  modeLabel,
  externalUrl = '',
  sourceName = '',
  sourceDomain = '',
  sourceFavicon = '',
  isExternalEmbed = false,
  autoFetchInitialUrl = false,
  onFetched,
  onClearExternal,
}) => {
  const [urlInput, setUrlInput] = useState(externalUrl);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState('');
  const [fetchNotice, setFetchNotice] = useState('');
  const [lastFetchedMeta, setLastFetchedMeta] = useState<ExternalEmbedMetadata | null>(null);
  const autoFetchedRef = useRef(false);

  const copy = MODE_COPY[modeLabel] || MODE_COPY.post;

  React.useEffect(() => {
    if (externalUrl && externalUrl !== urlInput) {
      setUrlInput(externalUrl);
    }
  }, [externalUrl]);

  const handleFetch = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl ?? urlInput).trim();
    if (!targetUrl) {
      setFetchError('Prilepite veljavno spletno povezavo (https://...).');
      setFetchNotice('');
      return;
    }

    setIsLoading(true);
    setFetchError('');
    setFetchNotice('');
    try {
      const meta = await fetchExternalEmbedUrl(targetUrl);
      setLastFetchedMeta(meta);
      setUrlInput(meta.url);
      if (meta.partial && meta.warning) {
        setFetchNotice(meta.warning);
      }
      onFetched(meta);
    } catch (err: any) {
      setFetchError(err?.message || 'Podatkov s te strani žal ni bilo mogoče pridobiti.');
    } finally {
      setIsLoading(false);
    }
  };

  React.useEffect(() => {
    if (autoFetchInitialUrl && externalUrl && !autoFetchedRef.current && !isExternalEmbed) {
      autoFetchedRef.current = true;
      void handleFetch(externalUrl);
    }
  }, [autoFetchInitialUrl, externalUrl, isExternalEmbed]);

  const activeDomain = lastFetchedMeta?.domain || sourceDomain;
  const activeSiteName = lastFetchedMeta?.siteName || sourceName || activeDomain;
  const activeFavicon = lastFetchedMeta?.faviconUrl || sourceFavicon;
  const activeUrl = lastFetchedMeta?.url || externalUrl;
  const hasActiveExternal = Boolean(isExternalEmbed && activeUrl);

  return (
    <div className="p-3.5 rounded-2xl bg-surface-container-low/70 border border-outline-variant flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-on-surface leading-tight">
              {copy.heading}
            </div>
            <p className="text-[12px] text-on-surface-variant leading-snug mt-0.5">
              {copy.desc}
            </p>
          </div>
        </div>

        {hasActiveExternal && (
          <button
            type="button"
            onClick={() => {
              setLastFetchedMeta(null);
              setUrlInput('');
              setFetchError('');
              setFetchNotice('');
              onClearExternal();
            }}
            className="text-[11px] font-semibold text-outline hover:text-error flex items-center gap-1 px-2 py-1 rounded-full hover:bg-error/10 transition-colors cursor-pointer shrink-0"
            title="Odstrani povezavo"
          >
            <X className="w-3.5 h-3.5" />
            <span>Odstrani</span>
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Link2 className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onPaste={(e) => {
              const pasted = e.clipboardData.getData('text').trim();
              if (/^https?:\/\/\S+$/i.test(pasted) && !isLoading) {
                setUrlInput(pasted);
                e.preventDefault();
                void handleFetch(pasted);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleFetch();
              }
            }}
            aria-label={copy.aria}
            placeholder={copy.placeholder}
            className="w-full bg-white pl-9 pr-3 py-2.5 rounded-full text-[13px] text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-primary/25 border border-outline-variant focus:border-primary"
          />
        </div>

        <button
          type="button"
          onClick={() => void handleFetch()}
          disabled={isLoading || !urlInput.trim()}
          className="px-4 py-2.5 rounded-full bg-on-surface hover:bg-on-surface/90 text-white text-[13px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 shrink-0 whitespace-nowrap"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Nalagam…</span>
            </>
          ) : hasActiveExternal ? (
            <>
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Osveži</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Pridobi</span>
            </>
          )}
        </button>
      </div>

      {fetchError && (
        <div className="px-3 py-2 rounded-xl bg-error/10 border border-error/20 text-error text-[12px] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}

      {fetchNotice && !fetchError && (
        <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 text-[12px] flex items-start gap-2 leading-snug">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{fetchNotice}</span>
        </div>
      )}

      {hasActiveExternal && (
        <div className="p-2.5 rounded-xl bg-white border border-outline-variant flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-12 h-12 rounded-lg overflow-hidden border border-outline-variant/60 shrink-0 bg-surface-container-low">
              <ResilientEmbedImage
                src={lastFetchedMeta?.imageUrl}
                fallbackSrcs={lastFetchedMeta?.images}
                alt={lastFetchedMeta?.title || activeSiteName || 'Predogled'}
                className="w-full h-full object-cover"
                placeholderProps={{
                  postType: modeLabel === 'event' || modeLabel === 'post' ? 'ad' : modeLabel,
                  sourceDomain: activeDomain,
                  sourceName: activeSiteName,
                  sourceFavicon: activeFavicon,
                  externalUrl: activeUrl,
                  variant: 'embed',
                }}
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] text-secondary font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Predogled povezave pripravljen</span>
              </div>
              <div className="flex items-center gap-1.5 text-[12px] text-on-surface font-medium truncate mt-0.5">
                {activeFavicon && (
                  <img
                    src={activeFavicon}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-3.5 h-3.5 rounded-xs shrink-0"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                )}
                <span className="font-semibold truncate">{activeSiteName}</span>
                {activeDomain && activeDomain !== activeSiteName.toLowerCase() && (
                  <span className="text-outline truncate">· {activeDomain}</span>
                )}
              </div>
            </div>
          </div>

          <a
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[12px] font-semibold text-primary hover:underline flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <span>Odpri</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}
    </div>
  );
};
