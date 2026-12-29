'use client';

import React, { useState } from 'react';
import { X, KeyRound } from 'lucide-react';
import { useToast } from '@/components/ToastProvider';
import { AuthUser } from '@/lib/triple-state';
import { classifyApiError } from '@/lib/api-error';
import { useModalFocusTrap } from '@/hooks/useModalFocusTrap';
import {
  GUEST_HISTORY_STORAGE_KEY,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  validateEmail,
  validatePassword,
} from '@/lib/validation';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (user: AuthUser, mode: 'login' | 'signup') => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const { toast } = useToast();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleClose = () => {
    setEmail('');
    setPassword('');
    onClose();
  };

  const modalRef = useModalFocusTrap(isOpen, handleClose);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const emailError = validateEmail(email);
    if (emailError) {
      toast.warning(emailError, 'Invalid Email');
      return;
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      toast.warning(passwordError, 'Invalid Password');
      return;
    }

    let guestGalleryIds: string[] = [];
    if (mode === 'signup') {
      try {
        const raw = localStorage.getItem(GUEST_HISTORY_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Array<{ galleryId?: string }>;
          guestGalleryIds = parsed
            .map(item => item.galleryId)
            .filter((id): id is string => Boolean(id));
        }
      } catch {
        guestGalleryIds = [];
      }
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: mode,
          email: email.trim(),
          password,
          ...(mode === 'signup' ? { guestGalleryIds } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        const classified = classifyApiError(res, data.error, 'Authentication failed');
        toast.error(classified.message, classified.title);
        return;
      }

      // On signup: guest vaults are migrated to DB, so clear local guest cache.
      // On login: keep local guest cache temporarily so parent can compare & ask Merge vs Discard.
      if (mode === 'signup') {
        try {
          localStorage.removeItem(GUEST_HISTORY_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
      }

      const successMsg =
        mode === 'login'
          ? 'Welcome back! Vault unlocked.'
          : data.migratedCount > 0
            ? `Account created and ${data.migratedCount} local link(s) synced to your vault.`
            : 'Account created successfully.';

      toast.success(successMsg, 'Authenticated');
      setEmail('');
      setPassword('');
      onSuccess(data.user, mode);
      onClose();
    } catch (err: unknown) {
      const classified = classifyApiError(
        null,
        err instanceof Error ? err.message : undefined,
        'Unable to reach authentication service'
      );
      toast.error(classified.message, classified.title);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 999999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
      onClick={handleClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'login' ? 'Vault Authentication' : 'Create Vault Account'}
        onClick={e => e.stopPropagation()}
        style={{
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-subtle)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '400px',
          padding: '2rem',
          position: 'relative',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        }}
      >
        <button
          onClick={handleClose}
          style={{
            position: 'absolute',
            top: '1.25rem',
            right: '1.25rem',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
          }}
        >
          <X size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.5rem' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              background: 'rgba(59, 130, 246, 0.12)',
              border: '1px solid rgba(59, 130, 246, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#60a5fa',
            }}
          >
            <KeyRound size={16} />
          </div>
          <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-bright)' }}>
            {mode === 'login' ? 'Vault Authentication' : 'Create Vault Account'}
          </h2>
        </div>

        <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1.5rem', lineHeight: 1.45 }}>
          {mode === 'login'
            ? 'Sign in to access your shared links repository and unlock extended retention.'
            : 'Register your account to preserve long-term share histories.'}
        </p>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label">Email address</label>
            <input
              type="email"
              className="text-input"
              placeholder="alex@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group" style={{ marginBottom: '1.5rem' }}>
            <label className="form-label">Password ({PASSWORD_MIN_LENGTH}–{PASSWORD_MAX_LENGTH} characters)</label>
            <input
              type="password"
              className="text-input"
              placeholder="••••••••••••"
              minLength={PASSWORD_MIN_LENGTH}
              maxLength={PASSWORD_MAX_LENGTH}
              value={password}
              onChange={e => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="action-submit-button" disabled={loading} style={{ margin: 0 }}>
            {loading ? 'Verifying...' : mode === 'login' ? 'Unlock Vault' : 'Create Account'}
          </button>
        </form>

        <div style={{ marginTop: '1.25rem', textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
          {mode === 'login' ? (
            <span>
              Don’t have an account?{' '}
              <button
                type="button"
                onClick={() => setMode('signup')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent-primary)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sign up
              </button>
            </span>
          ) : (
            <span>
              Already registered?{' '}
              <button
                type="button"
                onClick={() => setMode('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--accent-primary)',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Sign in
              </button>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
