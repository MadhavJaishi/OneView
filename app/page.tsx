'use client';

import React, { useState, useEffect } from 'react';
import { AuthUser } from '@/lib/triple-state';
import { classifyApiError } from '@/lib/api-error';
import { compressImageFile } from '@/lib/image-compress';
import { GUEST_HISTORY_STORAGE_KEY } from '@/lib/validation';
import type { CompleteGallery } from '@/lib/db';
import {
  useHistoryVault,
  mapGalleriesToHistoryItems,
  loadGuestHistoryFromStorage,
} from '@/hooks/useHistoryVault';
import { useToast } from '@/components/ToastProvider';
import { AuthModal } from '@/components/AuthModal';
import { QrModal } from '@/components/QrModal';
import { StudioHeader, AppTheme } from '@/components/StudioHeader';
import { AssetPayloadSection, StagedFile } from '@/components/AssetPayloadSection';
import { SecurityPolicySection } from '@/components/SecurityPolicySection';
import { GeneratedLinkModal, GeneratedLinkModalData } from '@/components/GeneratedLinkModal';
import { SecurityBadgesFooter } from '@/components/SecurityBadgesFooter';
import { HistoryVaultModal } from '@/components/HistoryVaultModal';
import { GearsLoader } from '@/components/GearsLoader';
import { VaultProgressOverlay } from '@/components/VaultProgressOverlay';

export default function Dashboard() {
  const { toast, confirmModal } = useToast();

  // Startup theme initialization loader (runs once per website session)
  const [isReady, setIsReady] = useState(false);

  // Theme state
  const [theme, setTheme] = useState<AppTheme>('blue');

  // Mode and form states
  const [activeTab, setActiveTab] = useState<'media' | 'proxy'>('media');
  const [title, setTitle] = useState('');
  const [proxyUrl, setProxyUrl] = useState('');
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [hours, setHours] = useState(24);
  const [watermarkEnabled, setWatermarkEnabled] = useState(true);
  const [watermarkText, setWatermarkText] = useState('RESTRICTED VIEW');
  const [singleUse, setSingleUse] = useState(true);

  // Result and progress states
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdLinks, setCreatedLinks] = useState<GeneratedLinkModalData | null>(null);
  const [showGeneratedModal, setShowGeneratedModal] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Auth & History states
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const {
    historyList,
    setHistoryList,
    loadingHistory,
    fetchHistory,
    handleRevoke,
    handleDelete,
    handleRestore,
  } = useHistoryVault({ user, createdLinks, setCreatedLinks });

  // Utility modals
  const [qrModalData, setQrModalData] = useState<{ isOpen: boolean; url: string; title: string }>({
    isOpen: false,
    url: '',
    title: '',
  });

  // Apply theme to document and persist across visits
  useEffect(() => {
    const savedTheme = localStorage.getItem('oneview_theme') as AppTheme;
    const initialTheme = savedTheme || 'blue';
    document.documentElement.setAttribute('data-theme', initialTheme);
    const timer = setTimeout(() => {
      setTheme(initialTheme);
      setIsReady(true);
      sessionStorage.setItem('oneview_initialized', 'true');
    }, 1800);
    return () => clearTimeout(timer);
  }, []);

  const handleThemeChange = (newTheme: AppTheme) => {
    setTheme(newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
    localStorage.setItem('oneview_theme', newTheme);
  };

  useEffect(() => {
    fetch('/api/auth')
      .then(res => res.json())
      .then(data => {
        setUser(data.authenticated ? data.user : null);
      })
      .catch(() => setUser(null));
    // Auto preload history list if authenticated
    fetch('/api/gallery')
      .then(res => res.json())
      .then(data => {
        if (data.success && data.galleries) {
          setHistoryList(mapGalleriesToHistoryItems(data.galleries as CompleteGallery[]));
        }
      })
      .catch(() => {});
  }, [setHistoryList]);

  // Inter-domain paste listener
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      if (activeTab !== 'media') return;
      const items = e.clipboardData?.items;
      if (!items) return;

      const newFiles: StagedFile[] = [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const blob = items[i].getAsFile();
          if (blob) {
            const compressed = await compressImageFile(blob);
            newFiles.push({
              file: compressed.file,
              previewUrl: URL.createObjectURL(compressed.file),
              originalSize: compressed.originalSize,
              compressedSize: compressed.compressedSize,
            });
          }
        }
      }

      if (newFiles.length > 0 && !isSubmitting) {
        setStagedFiles(prev => [...prev, ...newFiles]);
        toast.info(`Pasted ${newFiles.length} image(s) from clipboard.`, 'Asset Captured');
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [activeTab, isSubmitting, toast]);

  const handleOpenHistory = () => {
    if (isSubmitting) return;
    setShowHistoryModal(true);
    fetchHistory();
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {
      // Clear local session state even if network request fails
    }
    try {
      localStorage.removeItem(GUEST_HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setUser(null);
    setHistoryList([]);
    setCreatedLinks(null);
    setShowGeneratedModal(false);
    setShowHistoryModal(false);
    toast.info('Signed out of Vault account.');
  };

  // Drag & drop handlers
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (activeTab !== 'media' || isSubmitting) return;

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const droppedFiles = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
      const staged = await Promise.all(
        droppedFiles.map(async rawFile => {
          const compressed = await compressImageFile(rawFile);
          return {
            file: compressed.file,
            previewUrl: URL.createObjectURL(compressed.file),
            originalSize: compressed.originalSize,
            compressedSize: compressed.compressedSize,
          };
        })
      );
      setStagedFiles(prev => [...prev, ...staged]);
      return;
    }

    const html = e.dataTransfer.getData('text/html');
    const uri = e.dataTransfer.getData('text/uri-list');

    if (html || uri) {
      let candidateUrl = uri;
      if (!candidateUrl && html) {
        const match = html.match(/<img[^>]+src=["']([^"']+)["']/i);
        if (match && match[1]) {
          candidateUrl = match[1];
        }
      }

      if (candidateUrl && candidateUrl.startsWith('http')) {
        try {
          const res = await fetch(candidateUrl);
          const blob = await res.blob();
          const file = new File([blob], `snatched-${Date.now()}.png`, { type: blob.type || 'image/png' });
          const compressed = await compressImageFile(file);
          setStagedFiles(prev => [
            ...prev,
            {
              file: compressed.file,
              previewUrl: URL.createObjectURL(compressed.file),
              originalSize: compressed.originalSize,
              compressedSize: compressed.compressedSize,
            },
          ]);
        } catch {
          console.warn('Inter-domain snatch fetch blocked by CORS');
        }
      }
    }
  };

  // Form Submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeTab === 'media' && stagedFiles.length === 0) {
      toast.warning('Please select at least one visual asset to share.');
      return;
    }
    if (activeTab === 'proxy' && !proxyUrl.trim()) {
      toast.warning('Please enter a target URL for the masked proxy relay.');
      return;
    }

    if (!user && hours > 24) {
      toast.warning('Unregistered sessions are restricted to a 24-hour retention cap. Log in for 7 days.', 'Limited Time Policy');
      setHours(24);
      return;
    }

    setIsSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('type', activeTab);
      formData.append('title', title || (activeTab === 'proxy' ? 'Masked Web Session' : 'Protected Asset Collection'));
      formData.append('hours', hours.toString());
      formData.append('singleUse', singleUse.toString());
      formData.append('watermarkEnabled', watermarkEnabled.toString());
      formData.append('watermarkText', watermarkText);

      if (activeTab === 'proxy') {
        formData.append('proxyTargetUrl', proxyUrl.trim());
      } else {
        stagedFiles.forEach(sf => {
          formData.append('files', sf.file);
        });
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      let res: Response;
      try {
        res = await fetch('/api/upload', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeoutId);
      }

      const data = await res.json();
      if (!res.ok || !data.success) {
        const classified = classifyApiError(res, data.error, 'Failed to seal vault');
        toast.error(classified.message, classified.title);
        return;
      }

      const linkData: GeneratedLinkModalData = {
        galleryId: data.gallery.id,
        shortUrl: `${window.location.origin}${data.shareLink.short_url}`,
        seedUrl: `${window.location.origin}${data.shareLink.seed_url}`,
        expiresAt: data.shareLink.expires_at,
        shortCode: data.shareLink.short_code,
        isRevoked: false,
        title: title || (activeTab === 'proxy' ? 'Masked Web Session' : 'Protected Asset Collection'),
        type: activeTab,
        hours,
        singleUse,
        watermarkEnabled,
        watermarkText,
        assetCount: activeTab === 'media' ? stagedFiles.length : undefined,
      };

      setCreatedLinks(linkData);
      setShowGeneratedModal(true);
      toast.success('Secure link generated and stored in database.', 'Vault Ready');

      // Persist guest link metadata locally so it can be migrated if the guest signs up later
      if (!user) {
        try {
          const existingRaw = localStorage.getItem(GUEST_HISTORY_STORAGE_KEY);
          const existing = existingRaw ? (JSON.parse(existingRaw) as GeneratedLinkModalData[]) : [];
          localStorage.setItem(
            GUEST_HISTORY_STORAGE_KEY,
            JSON.stringify([linkData, ...existing])
          );
        } catch {
          // Ignore storage quota errors
        }
      }

      fetchHistory();
      setStagedFiles([]);
      setProxyUrl('');
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        toast.error('Request timed out after 10 seconds. Please try again.', 'Timeout Error');
      } else {
        const classified = classifyApiError(
          null,
          err instanceof Error ? err.message : undefined,
          'Failed to seal vault'
        );
        toast.error(classified.message, classified.title);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isReady) {
    return <GearsLoader />;
  }

  return (
    <div className='app-shell'>
      {/* Studio Header & Navigation */}
      <StudioHeader
        user={user}
        currentTheme={theme}
        onThemeChange={handleThemeChange}
        onOpenHistory={handleOpenHistory}
      />

      {/* Main Studio Two-Column Grid */}
      <div className='studio-grid'>
        {/* Left Column: Visual Assets or Masked Web Tunnel */}
        <AssetPayloadSection
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          stagedFiles={stagedFiles}
          setStagedFiles={setStagedFiles}
          proxyUrl={proxyUrl}
          setProxyUrl={setProxyUrl}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
          onDrop={handleDrop}
        />

        {/* Right Column: Security Policy & Lifespan Options */}
        <SecurityPolicySection
          title={title}
          setTitle={setTitle}
          hours={hours}
          setHours={setHours}
          singleUse={singleUse}
          setSingleUse={setSingleUse}
          watermarkEnabled={watermarkEnabled}
          setWatermarkEnabled={setWatermarkEnabled}
          watermarkText={watermarkText}
          setWatermarkText={setWatermarkText}
          isSubmitting={isSubmitting}
          user={user}
          onRequireAuth={() => {
            setShowAuthModal(true);
            toast.warning(
              "7-day retention requires Vault authentication.",
              "Session Limit",
            );
          }}
          onSubmit={handleSubmit}
        />
      </div>

      {/* Security Feature Badges */}
      <SecurityBadgesFooter />

      {/* Vault Sealing Progress Overlay */}
      <VaultProgressOverlay
        isOpen={isSubmitting}
        type={activeTab}
        assetCount={stagedFiles.length}
      />

      {/* Vault Sealed & Generated Link Modal */}
      <GeneratedLinkModal
        isOpen={showGeneratedModal}
        onClose={() => setShowGeneratedModal(false)}
        linkData={createdLinks}
        onRevoke={(galleryId) => {
          handleRevoke(galleryId);
          setShowGeneratedModal(false);
        }}
      />

      {/* Authentication Modal */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={async (authenticatedUser, authMode) => {
          setUser(authenticatedUser);
          setShowHistoryModal(true);

          // Fetch logged-in user's galleries from DB
          let userGalleryIds = new Set<string>();
          try {
            const res = await fetch('/api/gallery');
            const data = await res.json();
            if (res.ok && data.success && Array.isArray(data.galleries)) {
              const mapped = mapGalleriesToHistoryItems(data.galleries as CompleteGallery[]);
              setHistoryList(mapped);
              userGalleryIds = new Set(mapped.map(item => item.id));
            }
          } catch {
            fetchHistory();
          }

          if (authMode === 'login') {
            const localItems = loadGuestHistoryFromStorage();
            const localOnlyItems = localItems.filter(item => !userGalleryIds.has(item.id));
            const localIds = localOnlyItems.map(item => item.id);

            if (localOnlyItems.length > 0) {
              confirmModal({
                title: 'Merge or Discard Local Data?',
                message: `You have ${localOnlyItems.length} local link(s) created before signing in. Do you want to merge the local data into your account or discard it? (Discard will permanently erase the local data and active links.)`,
                confirmText: 'Merge Local Data',
                cancelText: 'Discard Local Data',
                onConfirm: async () => {
                  try {
                    const res = await fetch('/api/auth', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'merge-guest', guestGalleryIds: localIds }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) {
                      const classified = classifyApiError(res, data.error, 'Failed to merge local data');
                      toast.error(classified.message, classified.title);
                      return;
                    }
                    localStorage.removeItem(GUEST_HISTORY_STORAGE_KEY);
                    toast.success(`Merged ${localOnlyItems.length} local link(s) into your vault.`, 'Merged');
                    fetchHistory();
                  } catch (err: unknown) {
                    const classified = classifyApiError(
                      null,
                      err instanceof Error ? err.message : undefined,
                      'Failed to merge local data'
                    );
                    toast.error(classified.message, classified.title);
                  }
                },
                onCancel: async () => {
                  try {
                    const res = await fetch('/api/auth', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'discard-guest', guestGalleryIds: localIds }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.success) {
                      const classified = classifyApiError(res, data.error, 'Failed to discard local data');
                      toast.error(classified.message, classified.title);
                      return;
                    }
                    localStorage.removeItem(GUEST_HISTORY_STORAGE_KEY);
                    toast.info('Local data and its active links have been permanently erased.', 'Discarded');
                    fetchHistory();
                  } catch (err: unknown) {
                    const classified = classifyApiError(
                      null,
                      err instanceof Error ? err.message : undefined,
                      'Failed to discard local data'
                    );
                    toast.error(classified.message, classified.title);
                  }
                },
              });
            } else {
              try {
                localStorage.removeItem(GUEST_HISTORY_STORAGE_KEY);
              } catch {
                // Ignore storage errors
              }
            }
          }
        }}
      />

      {/* History Vault Drawer / Modal */}
      <HistoryVaultModal
        isOpen={showHistoryModal}
        onClose={() => {
          setShowHistoryModal(false);
          fetchHistory();
        }}
        user={user}
        onLogout={handleLogout}
        onOpenAuth={() => {
          setShowHistoryModal(false);
          setShowAuthModal(true);
        }}
        loading={loadingHistory}
        historyList={historyList}
        onOpenQr={(url, itemTitle) => {
          setQrModalData({ isOpen: true, url, title: itemTitle });
          fetchHistory();
        }}
        onOpenLink={(url) => {
          window.open(url, "_blank", "noreferrer");
          // Since opening a single-use link consumes it on the server, re-sync immediately
          setTimeout(() => {
            fetchHistory();
          }, 800);
        }}
        onRestore={(galleryId) => {
          handleRestore(galleryId);
        }}
        onRevoke={(galleryId) => {
          handleRevoke(galleryId);
        }}
        onDelete={(galleryId) => {
          handleDelete(galleryId);
        }}
      />

      {/* Instant QR Share Modal */}
      <QrModal
        isOpen={qrModalData.isOpen}
        onClose={() => setQrModalData({ isOpen: false, url: "", title: "" })}
        url={qrModalData.url}
        title={qrModalData.title}
      />
    </div>
  );
}
