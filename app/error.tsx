'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { ShieldAlert, RotateCcw, ArrowLeft } from 'lucide-react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error('Unhandled application error:', error);
  }, [error]);

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
        background: 'var(--bg-app)',
      }}
    >
      <div
        className="studio-card"
        style={{
          maxWidth: '460px',
          width: '100%',
          height: 'auto',
          textAlign: 'center',
          padding: '2.25rem 1.75rem',
        }}
      >
        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1.25rem auto',
          }}
        >
          <ShieldAlert size={28} style={{ color: 'var(--accent-danger)' }} />
        </div>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 700, color: 'var(--text-bright)', marginBottom: '0.6rem' }}>
          Something went wrong
        </h2>
        <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)', lineHeight: 1.55, marginBottom: '1.75rem' }}>
          An unexpected error occurred while rendering this view. You can retry or return to the studio dashboard.
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={reset}
            className="action-submit-button"
            style={{ width: 'auto', marginTop: 0, padding: '0.65rem 1.25rem' }}
          >
            <RotateCcw size={15} /> Try Again
          </button>
          <Link href="/" className="return-dashboard-btn">
            <ArrowLeft size={15} /> Return to Dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
