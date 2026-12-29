'use client';

import React, { useEffect, useState, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { AntiLeakShield } from '@/components/AntiLeakShield';
import { HorizontalKineticViewport } from '@/components/HorizontalKineticViewport';
import { StealthProxyViewer } from '@/components/StealthProxyViewer';
import { ShieldCheck, ShieldAlert, Clock, Lock, ArrowLeft, Eye } from 'lucide-react';

interface ViewerGalleryData {
  id: string;
  title: string;
  type: 'media' | 'proxy';
  watermarkText?: string;
  images: Array<{ id: string; url: string; filename: string; size_bytes: number; mime_type: string }>;
  isProxy: boolean;
  targetUrl?: string | null;
  proxyPath?: string | null;
}

interface WatermarkData {
  sessionId: string;
  clientHash: string;
  timeTag: string;
  watermarkText: string;
}

function ViewerContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const code = (params?.code as string) || '';
  const isPreview = searchParams?.get('preview') === '1';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [galleryData, setGalleryData] = useState<ViewerGalleryData | null>(null);
  const [watermark, setWatermark] = useState<WatermarkData | null>(null);
  const hasCalled = useRef(false);

  useEffect(() => {
    if (!code || hasCalled.current) return;
    hasCalled.current = true;

    const validateToken = async () => {
      try {
        const res = await fetch('/api/validate-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: code, preview: isPreview }),
        });

        const data = await res.json();
        if (!res.ok || !data.success) {
          setError(data.error || 'Access to this vault is restricted or expired');
          setLoading(false);
          return;
        }

        setGalleryData(data.gallery);
        setWatermark(data.watermarkData);
      } catch (err: unknown) {
        setError((err instanceof Error ? err.message : "Unknown error") || 'Verification failed');
      } finally {
        setLoading(false);
      }
    };

    validateToken();
  }, [code, isPreview]);

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem',
          textAlign: 'center',
          background: 'var(--bg-app)',
        }}
      >
        <div className="kinetic-glow" style={{ borderRadius: '50%', padding: '1rem', marginBottom: '1.5rem' }}>
          <ShieldCheck size={48} style={{ color: 'var(--accent-primary)' }} />
        </div>
        <h2
          style={{
            fontSize: 'clamp(1.05rem, 3.5vw, 1.25rem)',
            fontWeight: 600,
            color: 'var(--text-bright)',
            marginBottom: '0.5rem',
          }}
        >
          Verifying OneView Security Token...
        </h2>
        <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', maxWidth: '420px', lineHeight: 1.5 }}>
          Performing dynamic clock alignment & single-session attestation.
        </p>
      </div>
    );
  }

  if (error || !galleryData) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-primary)',
          padding: '2rem',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            background: 'rgba(255, 51, 68, 0.1)',
            padding: '1.25rem',
            borderRadius: '50%',
            marginBottom: '1.5rem',
            border: '1px solid rgba(255, 51, 68, 0.3)',
          }}
        >
          <ShieldAlert size={52} style={{ color: 'var(--accent-danger)' }} />
        </div>
        <h1 style={{ fontSize: '1.8rem', fontWeight: 700, marginBottom: '0.75rem' }}>
          Access Denied / Vault Expired
        </h1>
        <p style={{ color: 'var(--text-muted)', maxWidth: '480px', lineHeight: 1.6, marginBottom: '2rem' }}>
          {error || 'The requested resource is no longer available, was revoked, or the device limit was exceeded.'}
        </p>
        <Link
          href="/"
          className="return-dashboard-btn"
        >
          <ArrowLeft size={16} /> Return to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <AntiLeakShield
      sessionId={watermark?.sessionId}
      clientHash={watermark?.clientHash}
      timeTag={watermark?.timeTag}
      watermarkText={watermark?.watermarkText || galleryData.watermarkText || 'RESTRICTED VIEW'}
      isProxy={Boolean(galleryData?.isProxy)}
    >
      <div style={{ minHeight: '100vh', padding: '1.5rem', maxWidth: '1200px', margin: '0 auto' }}>
        <header
          style={{
            position: 'relative',
            zIndex: 1000000, // Higher than watermark to ensure zero watermark bleed on header
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '1rem 1.5rem',
            background: 'rgba(15, 23, 42, 0.95)',
            backdropFilter: 'blur(20px)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid rgba(59, 130, 246, 0.25)',
            boxShadow: '0 8px 30px rgba(0, 0, 0, 0.5)',
            marginBottom: '1.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <span
              style={{
                fontSize: '0.72rem',
                background: 'rgba(59, 130, 246, 0.15)',
                color: '#60a5fa',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                padding: '0.25rem 0.65rem',
                borderRadius: 'var(--radius-full)',
                fontWeight: 700,
                letterSpacing: '0.8px',
              }}
            >
              ONEVIEW PROTECTED
            </span>
            <h1 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-bright)' }}>
              {galleryData.title}
            </h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', fontSize: '0.8rem', color: 'var(--text-body)' }}>
            {isPreview && (
              <span
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.72rem',
                  background: 'rgba(16, 185, 129, 0.15)',
                  color: '#34d399',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  padding: '0.25rem 0.65rem',
                  borderRadius: 'var(--radius-full)',
                  fontWeight: 700,
                }}
              >
                <Eye size={13} /> PREVIEW AS RECIPIENT (UNLIMITED)
              </span>
            )}
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Clock size={14} style={{ color: '#60a5fa' }} /> Live Session Guard
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Lock size={14} style={{ color: '#60a5fa' }} /> Anti-Leak Shield Active
            </span>
          </div>
        </header>

        {galleryData.isProxy && (galleryData.targetUrl || galleryData.proxyPath) ? (
          <StealthProxyViewer
            targetUrl={galleryData.targetUrl ?? undefined}
            proxyPath={galleryData.proxyPath ?? undefined}
            title={galleryData.title}
          />
        ) : (
          <div>
            <div style={{ marginBottom: '1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              Horizontal Kinetic Viewport • {galleryData.images?.length || 0} Assets
            </div>
            <HorizontalKineticViewport
              images={galleryData.images}
              watermarkText={watermark?.watermarkText || galleryData.watermarkText || 'RESTRICTED VIEW'}
              sessionId={watermark?.sessionId}
            />
          </div>
        )}
      </div>
    </AntiLeakShield>
  );
}

export default function ProtectedViewer() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100vh', background: 'var(--bg-primary)' }} />}>
      <ViewerContent />
    </Suspense>
  );
}
