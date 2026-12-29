'use client';

import { useState, useCallback } from 'react';
import { GalleryEntryItem, AuthUser } from '@/lib/triple-state';
import { classifyApiError } from '@/lib/api-error';
import { GUEST_HISTORY_STORAGE_KEY } from '@/lib/validation';
import type { CompleteGallery } from '@/lib/db';
import type { GeneratedLinkModalData } from '@/components/GeneratedLinkModal';
import { useToast } from '@/components/ToastProvider';

export function mapGalleriesToHistoryItems(galleries: CompleteGallery[]): GalleryEntryItem[] {
  return galleries.map(g => ({
    id: g.id,
    title: g.title,
    type: g.type,
    short_code: g.share_link?.short_code || '',
    secure_seed: g.share_link?.secure_seed || '',
    expires_at: g.share_link?.expires_at || '',
    single_use: g.share_link?.single_use || false,
    images_count: g.images?.length || 0,
    created_at: g.created_at,
    revoked: Boolean(g.share_link?.revoked),
    view_count: g.share_link?.view_count || 0,
  }));
}

export function loadGuestHistoryFromStorage(): GalleryEntryItem[] {
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as GeneratedLinkModalData[];
    return parsed.map(item => ({
      id: item.galleryId,
      title: item.title || 'Protected Asset Collection',
      type: item.type || 'media',
      short_code: item.shortCode,
      secure_seed: '',
      expires_at: item.expiresAt,
      single_use: Boolean(item.singleUse),
      images_count: item.assetCount || 0,
      created_at: item.expiresAt,
      revoked: Boolean(item.isRevoked),
      view_count: 0,
    }));
  } catch {
    return [];
  }
}

interface UseHistoryVaultOptions {
  user: AuthUser | null;
  createdLinks: GeneratedLinkModalData | null;
  setCreatedLinks: React.Dispatch<React.SetStateAction<GeneratedLinkModalData | null>>;
}

export function useHistoryVault({
  user,
  createdLinks,
  setCreatedLinks,
}: UseHistoryVaultOptions) {
  const { toast, confirmModal } = useToast();
  const [historyList, setHistoryList] = useState<GalleryEntryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const fetchHistory = useCallback(async () => {
    setLoadingHistory(true);
    const start = Date.now();
    try {
      const res = await fetch('/api/gallery');
      const data = await res.json();

      if (!res.ok || !data.success) {
        const classified = classifyApiError(
          res,
          data.error,
          'Failed to load history vault from database'
        );
        toast.error(classified.message, classified.title);
        return;
      }

      if (data.success && data.galleries) {
        const mapped = mapGalleriesToHistoryItems(data.galleries as CompleteGallery[]);
        if (mapped.length === 0 && !user) {
          setHistoryList(loadGuestHistoryFromStorage());
        } else {
          setHistoryList(mapped);
        }
      }
    } catch (err: unknown) {
      if (!user) {
        setHistoryList(loadGuestHistoryFromStorage());
      } else {
        const classified = classifyApiError(
          null,
          err instanceof Error ? err.message : undefined,
          'Failed to load history vault from database'
        );
        toast.error(classified.message, classified.title);
      }
    } finally {
      const elapsed = Date.now() - start;
      if (elapsed < 500) {
        setTimeout(() => setLoadingHistory(false), 500 - elapsed);
      } else {
        setLoadingHistory(false);
      }
    }
  }, [user, toast]);

  const handleRevoke = useCallback(
    (galleryId: string) => {
      confirmModal({
        title: 'Revoke Secure Link',
        message:
          'Are you sure you want to revoke this link? Anyone with the URL will immediately receive an Access Revoked error, but its record will remain archived in your History Vault.',
        confirmText: 'Revoke Now',
        cancelText: 'Cancel',
        onConfirm: async () => {
          try {
            const res = await fetch('/api/gallery', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ galleryId, action: 'revoke' }),
            });
            const data = await res.json();
            if (!res.ok) {
              const classified = classifyApiError(res, data.error, 'Failed to revoke link');
              toast.error(classified.message, classified.title);
            } else {
              if (createdLinks && createdLinks.galleryId === galleryId) {
                setCreatedLinks(prev => (prev ? { ...prev, isRevoked: true } : null));
              }
              fetchHistory();
              toast.info('Access token revoked. Link is now disabled.', 'Link Revoked');
            }
          } catch (err: unknown) {
            const classified = classifyApiError(
              null,
              err instanceof Error ? err.message : undefined,
              'Network error during revocation'
            );
            toast.error(classified.message, classified.title);
          }
        },
      });
    },
    [confirmModal, createdLinks, setCreatedLinks, fetchHistory, toast]
  );

  const handleDelete = useCallback(
    (galleryId: string) => {
      confirmModal({
        title: 'Delete Link Item',
        message:
          'This will permanently delete this item, its files, and its access token from the database. This action is irreversible.',
        confirmText: 'Delete Item',
        cancelText: 'Keep Item',
        onConfirm: async () => {
          const previousHistory = historyList;
          const previousCreated = createdLinks;

          setHistoryList(prev => prev.filter(item => item.id !== galleryId));
          if (createdLinks && createdLinks.galleryId === galleryId) {
            setCreatedLinks(null);
          }

          try {
            const res = await fetch('/api/gallery', {
              method: 'DELETE',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ galleryId, action: 'delete' }),
            });
            const data = await res.json();
            if (!res.ok) {
              setHistoryList(previousHistory);
              setCreatedLinks(previousCreated);
              const classified = classifyApiError(res, data.error, 'Failed to delete in database');
              toast.error(classified.message, classified.title);
            } else {
              if (!user) {
                try {
                  const raw = localStorage.getItem(GUEST_HISTORY_STORAGE_KEY);
                  if (raw) {
                    const parsed = JSON.parse(raw) as GeneratedLinkModalData[];
                    localStorage.setItem(
                      GUEST_HISTORY_STORAGE_KEY,
                      JSON.stringify(parsed.filter(item => item.galleryId !== galleryId))
                    );
                  }
                } catch {
                  // Ignore storage errors
                }
              }
              fetchHistory();
              toast.info('Item and its access link permanently deleted.', 'Deleted');
            }
          } catch (err: unknown) {
            setHistoryList(previousHistory);
            setCreatedLinks(previousCreated);
            const classified = classifyApiError(
              null,
              err instanceof Error ? err.message : undefined,
              'Network error during deletion'
            );
            toast.error(classified.message, classified.title);
          }
        },
      });
    },
    [confirmModal, historyList, createdLinks, setCreatedLinks, user, fetchHistory, toast]
  );

  const handleRestore = useCallback(
    (galleryId: string) => {
      confirmModal({
        title: 'Reactivate Secure Link',
        message:
          'Restore this vault and reactivate its access link? This will renew the expiration clock for an additional 24 hours and reset single-use counters.',
        confirmText: 'Reactivate Link',
        cancelText: 'Cancel',
        onConfirm: async () => {
          try {
            const res = await fetch('/api/gallery', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ galleryId, extensionHours: 24 }),
            });
            const data = await res.json();
            if (!res.ok) {
              const classified = classifyApiError(res, data.error, 'Failed to restore link');
              toast.error(classified.message, classified.title);
            } else {
              if (createdLinks && createdLinks.galleryId === galleryId) {
                setCreatedLinks(prev =>
                  prev
                    ? {
                        ...prev,
                        isRevoked: false,
                        expiresAt: data.shareLink.expires_at,
                      }
                    : null
                );
              }
              fetchHistory();
              toast.success('Link successfully reactivated for 24 hours.', 'Vault Restored');
            }
          } catch (err: unknown) {
            const classified = classifyApiError(
              null,
              err instanceof Error ? err.message : undefined,
              'Network error during restoration'
            );
            toast.error(classified.message, classified.title);
          }
        },
      });
    },
    [confirmModal, createdLinks, setCreatedLinks, fetchHistory, toast]
  );

  return {
    historyList,
    setHistoryList,
    loadingHistory,
    fetchHistory,
    handleRevoke,
    handleDelete,
    handleRestore,
  };
}
