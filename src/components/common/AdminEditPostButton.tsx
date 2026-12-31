import React, { useState, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { Edit3, Loader2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { fetchDocumentById } from '../../services/firestoreService';
import { parseTags } from '../../utils/tagUtils';
import type { EditableItemType, EditablePostItem } from '../posts/EditPostModal';

const EditPostModal = lazy(() =>
  import('../posts/EditPostModal').then((m) => ({ default: m.EditPostModal }))
);

interface AdminEditPostButtonProps {
  id?: string;
  type: EditableItemType;
  fallbackItem?: Partial<EditablePostItem>;
  showLabel?: boolean;
  className?: string;
  onSaved?: () => void;
}

function mapDocToEditableItem(
  docType: EditableItemType,
  raw: Record<string, any>,
  fallback?: Partial<EditablePostItem>
): EditablePostItem {
  const resolvedTags = parseTags(raw.tags ?? fallback?.tags);
  const resolvedContent =
    raw.content ?? raw.description ?? fallback?.content ?? '';

  return {
    id: String(raw.id || fallback?.id || ''),
    type: docType,
    title: String(raw.title || fallback?.title || ''),
    subtitle: raw.subtitle ?? fallback?.subtitle,
    content: String(resolvedContent),
    category: String(raw.category || fallback?.category || docType),
    categoryName: raw.categoryName ?? fallback?.categoryName,
    subcategory: raw.subcategory ?? fallback?.subcategory,
    subcategoryName: raw.subcategoryName ?? fallback?.subcategoryName,
    make: raw.make ?? fallback?.make,
    thirdLevelCategory: raw.thirdLevelCategory ?? fallback?.thirdLevelCategory,
    authorName: String(raw.authorName || raw.organizer || raw.partner || fallback?.authorName || 'Avtor'),
    authorRole: raw.authorRole ?? fallback?.authorRole,
    authorId: raw.authorId ?? fallback?.authorId,
    authorAvatar: raw.authorAvatar ?? fallback?.authorAvatar,
    status: raw.status || fallback?.status || 'published',
    imageUrl: raw.imageUrl ?? raw.image ?? fallback?.imageUrl,
    images: Array.isArray(raw.images) ? raw.images : fallback?.images,
    attachments: Array.isArray(raw.attachments) ? raw.attachments : fallback?.attachments,
    price: raw.price ?? fallback?.price,
    oldPrice: raw.oldPrice ?? fallback?.oldPrice,
    newPrice: raw.newPrice ?? fallback?.newPrice,
    startDate: raw.startDate ?? fallback?.startDate,
    expirationDate: raw.expirationDate ?? fallback?.expirationDate,
    discount: raw.discount ?? fallback?.discount,
    promoCode: raw.promoCode ?? fallback?.promoCode,
    dealLink: raw.dealLink ?? raw.link ?? fallback?.dealLink,
    location: raw.location ?? raw.region ?? fallback?.location,
    eventDate: raw.eventDate ?? fallback?.eventDate,
    eventTime: raw.eventTime ?? fallback?.eventTime,
    eventDates: Array.isArray(raw.eventDates) ? raw.eventDates : fallback?.eventDates,
    eventSchedule: Array.isArray(raw.eventSchedule) ? raw.eventSchedule : fallback?.eventSchedule,
    ticketUrl: raw.ticketUrl ?? fallback?.ticketUrl,
    embedCode: raw.embedCode ?? fallback?.embedCode,
    embedOrientation: raw.embedOrientation ?? fallback?.embedOrientation,
    isExternalEmbed: raw.isExternalEmbed ?? fallback?.isExternalEmbed,
    externalUrl: raw.externalUrl ?? fallback?.externalUrl,
    sourceName: raw.sourceName ?? fallback?.sourceName,
    sourceDomain: raw.sourceDomain ?? fallback?.sourceDomain,
    sourceFavicon: raw.sourceFavicon ?? fallback?.sourceFavicon,
    fetchedAt: raw.fetchedAt ?? fallback?.fetchedAt,
    tags: resolvedTags.length > 0 ? resolvedTags : undefined,
    rejectionReason: raw.rejectionReason ?? fallback?.rejectionReason,
    likesCount: raw.likesCount ?? fallback?.likesCount,
    lovesCount: raw.lovesCount ?? fallback?.lovesCount,
    viewsCount: raw.viewsCount ?? fallback?.viewsCount,
    isPromoted: raw.isPromoted ?? fallback?.isPromoted,
    promotion: raw.promotion ?? fallback?.promotion,
    promotedUntil: raw.promotedUntil ?? fallback?.promotedUntil,
    promotionBadgeType: raw.promotionBadgeType ?? fallback?.promotionBadgeType,
  };
}

export const AdminEditPostButton: React.FC<AdminEditPostButtonProps> = ({
  id,
  type,
  fallbackItem,
  showLabel = false,
  className,
  onSaved,
}) => {
  const { currentUser } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [editableItem, setEditableItem] = useState<EditablePostItem | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const isAdminOrSuper =
    currentUser?.role === 'superadmin' || currentUser?.role === 'admin';

  if (!isAdminOrSuper || !id) {
    return null;
  }

  const handleOpen = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (isLoading) return;

    setIsLoading(true);
    try {
      const preferred = type === 'post' ? 'blog' : type;
      const result = await fetchDocumentById(id, preferred);
      if (result?.data) {
        const mappedType: EditableItemType =
          result.type === 'ad'
            ? 'ad'
            : result.type === 'event'
            ? 'event'
            : result.type === 'deal'
            ? 'deal'
            : 'post';
        setEditableItem(mapDocToEditableItem(mappedType, result.data, { ...fallbackItem, id }));
      } else {
        setEditableItem(mapDocToEditableItem(type, { id }, fallbackItem));
      }
      setIsOpen(true);
    } catch (err) {
      console.error('Napaka pri nalaganju objave za urejanje:', err);
      setEditableItem(mapDocToEditableItem(type, { id }, fallbackItem));
      setIsOpen(true);
    } finally {
      setIsLoading(false);
    }
  };

  const buttonClass =
    className ||
    'p-1 rounded-full hover:bg-primary/10 text-on-surface-variant hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1 disabled:opacity-50';

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        disabled={isLoading}
        className={buttonClass}
        title="Uredi objavo (Admin)"
        aria-label="Uredi objavo"
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" aria-hidden="true" />
        ) : (
          <Edit3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        {showLabel && <span>Uredi</span>}
      </button>

      {isOpen && editableItem && typeof document !== 'undefined' &&
        createPortal(
          <Suspense fallback={null}>
            <EditPostModal
              isOpen={isOpen}
              onClose={() => setIsOpen(false)}
              item={editableItem}
              onSaved={() => {
                setIsOpen(false);
                onSaved?.();
              }}
            />
          </Suspense>,
          document.body
        )}
    </>
  );
};
