'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

interface VaultProgressOverlayProps {
  isOpen: boolean;
  type: 'media' | 'proxy';
  assetCount?: number;
}

export const VaultProgressOverlay: React.FC<VaultProgressOverlayProps> = ({
  isOpen,
  type,
  assetCount = 0,
}) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!isOpen) return;

    const startTime = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      // Smoothly ease toward 94% over ~6 seconds while awaiting server response
      const eased = Math.min(94, Math.round(94 * (1 - Math.exp(-elapsed / 1800))));
      setProgress(Math.max(6, eased));
    }, 80);

    return () => {
      clearInterval(interval);
      setProgress(0);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const stageText =
    progress < 35
      ? type === 'proxy'
        ? 'Validating masked web tunnel...'
        : `Baking watermarks into ${assetCount || 1} asset(s)...`
      : progress < 70
        ? 'Uploading encrypted payload to vault...'
        : 'Sealing cryptographic access token...';

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Generating protected link"
    >
      <div
        className="studio-card"
        style={{
          width: '100%',
          maxWidth: '420px',
          textAlign: 'center',
          padding: '2rem 1.75rem',
        }}
      >
        <div
          className="brand-icon-box"
          style={{
            width: '48px',
            height: '48px',
            margin: '0 auto 1rem auto',
          }}
        >
          <ShieldCheck size={24} />
        </div>

        <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-bright)', marginBottom: '0.35rem' }}>
          Sealing Protected Vault
        </h3>
        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1.35rem' }}>
          {stageText}
        </p>

        {/* Horizontal Progress Bar */}
        <div
          style={{
            width: '100%',
            height: '10px',
            borderRadius: '9999px',
            background: 'var(--bg-input)',
            border: '1px solid var(--border-subtle)',
            overflow: 'hidden',
            marginBottom: '0.65rem',
          }}
        >
          <div
            style={{
              width: `${progress}%`,
              height: '100%',
              borderRadius: '9999px',
              background: 'linear-gradient(90deg, var(--accent-primary), var(--accent-emerald))',
              transition: 'width 0.15s ease-out',
            }}
          />
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '0.75rem',
            color: 'var(--text-muted)',
            fontFamily: 'var(--font-mono)',
          }}
        >
          <span>{type === 'proxy' ? 'WEB RELAY' : 'MEDIA VAULT'}</span>
          <span style={{ color: 'var(--accent-primary)', fontWeight: 700 }}>{progress}%</span>
        </div>
      </div>
    </div>
  );
};
