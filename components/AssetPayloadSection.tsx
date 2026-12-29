'use client';

import React, { useRef } from 'react';
import { FileCheck, Globe, Upload } from 'lucide-react';
import { compressImageFile, formatBytes } from '@/lib/image-compress';

export interface StagedFile {
  file: File;
  previewUrl: string;
  originalSize?: number;
  compressedSize?: number;
}

interface AssetPayloadSectionProps {
  activeTab: 'media' | 'proxy';
  setActiveTab: (tab: 'media' | 'proxy') => void;
  stagedFiles: StagedFile[];
  setStagedFiles: React.Dispatch<React.SetStateAction<StagedFile[]>>;
  proxyUrl: string;
  setProxyUrl: (url: string) => void;
  isDragging: boolean;
  setIsDragging: (dragging: boolean) => void;
  onDrop: (e: React.DragEvent) => void;
  disabled?: boolean;
}

export const AssetPayloadSection: React.FC<AssetPayloadSectionProps> = ({
  activeTab,
  setActiveTab,
  stagedFiles,
  setStagedFiles,
  proxyUrl,
  setProxyUrl,
  isDragging,
  setIsDragging,
  onDrop,
  disabled = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <section
      className="studio-card"
      style={disabled ? { opacity: 0.65, pointerEvents: 'none' } : undefined}
      aria-busy={disabled}
    >
      <div className="mode-pill-bar">
        <button
          type="button"
          disabled={disabled}
          className={`mode-pill-tab ${activeTab === 'media' ? 'active' : ''}`}
          onClick={() => setActiveTab('media')}
        >
          <FileCheck size={16} /> Visual Assets
        </button>
        <button
          type="button"
          disabled={disabled}
          className={`mode-pill-tab ${activeTab === 'proxy' ? 'active' : ''}`}
          onClick={() => setActiveTab('proxy')}
        >
          <Globe size={16} /> Masked Web Tunnel
        </button>
      </div>

      {activeTab === 'media' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div
            className={`upload-canvas ${isDragging ? 'active-drag' : ''}`}
            style={{
              height: '210px',
              maxHeight: '210px',
              flex: 'none',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            onDrop={onDrop}
            onDragOver={e => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={e => {
              e.preventDefault();
              setIsDragging(false);
            }}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              type="file"
              ref={fileInputRef}
              style={{ display: 'none' }}
              multiple
              accept="image/*"
              onChange={async e => {
                if (e.target.files) {
                  const selected = Array.from(e.target.files);
                  const compressed = await Promise.all(
                    selected.map(async rawFile => {
                      const res = await compressImageFile(rawFile);
                      return {
                        file: res.file,
                        previewUrl: URL.createObjectURL(res.file),
                        originalSize: res.originalSize,
                        compressedSize: res.compressedSize,
                      };
                    })
                  );
                  setStagedFiles(prev => [...prev, ...compressed]);
                  e.target.value = '';
                }
              }}
            />
            <div className="upload-icon-avatar">
              <Upload size={20} />
            </div>
            <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-bright)', marginBottom: '0.35rem' }}>
              Click to browse or drop media files
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Supports drag snatching from other tabs and Ctrl+C / Cmd+V paste
            </div>
          </div>

          {/* Staged Media Carousel */}
          {stagedFiles.length > 0 && (
            <div style={{ marginTop: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  Staged items ({stagedFiles.length}) •{' '}
                  {formatBytes(
                    stagedFiles.reduce((acc, sf) => acc + (sf.compressedSize ?? sf.file.size), 0)
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setStagedFiles([])}
                  style={{ background: 'none', border: 'none', color: 'var(--accent-danger)', fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  Remove All
                </button>
              </div>
              <div className="preview-carousel">
                {stagedFiles.map((sf, index) => {
                  const orig = sf.originalSize ?? sf.file.size;
                  const comp = sf.compressedSize ?? sf.file.size;
                  const wasCompressed = comp < orig;

                  return (
                    <div key={index} className="preview-thumbnail-card">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={sf.previewUrl} alt={sf.file.name} />
                      <span
                        style={{
                          position: 'absolute',
                          bottom: '6px',
                          left: '6px',
                          background: 'rgba(0,0,0,0.72)',
                          color: wasCompressed ? '#34d399' : '#e2e8f0',
                          borderRadius: '4px',
                          padding: '2px 5px',
                          fontSize: '0.65rem',
                          fontFamily: 'var(--font-mono)',
                          pointerEvents: 'none',
                        }}
                      >
                        {wasCompressed
                          ? `${formatBytes(orig)} → ${formatBytes(comp)}`
                          : formatBytes(comp)}
                      </span>
                      <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        setStagedFiles(prev => prev.filter((_, i) => i !== index));
                      }}
                      style={{
                        position: 'absolute',
                        top: '6px',
                        right: '6px',
                        background: 'rgba(0,0,0,0.7)',
                        border: 'none',
                        color: '#fff',
                        borderRadius: '4px',
                        width: '20px',
                        height: '20px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        fontSize: '0.75rem',
                      }}
                    >
                      ✕
                    </button>
                  </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'proxy' && (
        <div>
          <div className="form-group">
            <label className="form-label">Destination Web URL</label>
            <input
              type="url"
              className="text-input"
              placeholder="https://private-dashboard.company.internal"
              value={proxyUrl}
              onChange={e => setProxyUrl(e.target.value)}
              required
            />
          </div>
          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
            Shielded proxy tunnel: Target hostname is fully hidden from client inspection and proxied through isolated stream rewriting.
          </p>
        </div>
      )}
    </section>
  );
};
