import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { generateSessionId, hashCookie, getAuthenticatedUserId } from '@/lib/crypto';

export async function POST(req: NextRequest) {
  try {
    const { token, preview = false } = await req.json();

    if (!token || typeof token !== 'string') {
      return NextResponse.json({ success: false, error: 'Token is required' }, { status: 400 });
    }

    // 1. Resolve share link by token (matches either short_code or secure_seed)
    const shareLink = await db.getShareLinkByToken(token);
    if (!shareLink) {
      return NextResponse.json({ success: false, error: 'Link does not exist or has expired' }, { status: 404 });
    }

    // 2. Retrieve Gallery early to verify ownership for preview mode
    const gallery = await db.getGallery(shareLink.gallery_id);
    if (!gallery || gallery.is_deleted) {
      return NextResponse.json({ success: false, error: 'Gallery not found or deleted' }, { status: 404 });
    }

    const userId = getAuthenticatedUserId(req.cookies.get('oneview_auth')?.value);
    const creatorCookie = req.cookies.get('oneview_creator')?.value;
    const requesterHash = userId || creatorCookie
      ? hashCookie(userId ? `user:${userId}` : creatorCookie!)
      : null;
    const isCreatorPreview = Boolean(preview);

    if (isCreatorPreview) {
      if (!requesterHash || requesterHash !== gallery.creator_cookie_hash) {
        return NextResponse.json(
          {
            success: false,
            error: 'Preview Access Denied: Only the creator of this link can open the recipient preview.',
          },
          { status: 403 }
        );
      }
    } else {
      // 3. Check if revoked (skipped for verified creator preview)
      if (shareLink.revoked) {
        return NextResponse.json({ success: false, error: 'This access token has been revoked by the owner' }, { status: 410 });
      }

      // 4. Dynamic Clock Alignment Check (skipped for verified creator preview)
      const now = new Date();
      const expiresAt = new Date(shareLink.expires_at);
      if (now > expiresAt) {
        return NextResponse.json({ success: false, error: 'Security token expired' }, { status: 410 });
      }
    }

    // 4. Session Identification
    let sessionId = req.cookies.get('oneview_session')?.value;
    let setSessionCookie = false;

    if (!sessionId) {
      sessionId = generateSessionId();
      setSessionCookie = true;
    }

    // 5. Strict Single-Use (Burn-on-Open) Enforcement (skipped during verified creator preview)
    if (!isCreatorPreview) {
      if (shareLink.single_use) {
        // If already opened once, reject immediately (even on page refresh or same browser)
        if (shareLink.view_count >= 1 || shareLink.revoked) {
          return NextResponse.json({
            success: false,
            error: 'Single-Use Access Violation: This link was generated for one-time viewing only and has already been opened and consumed.'
          }, { status: 410 });
        }

        // Mark as burned/consumed in database immediately upon first access
        await db.updateShareLink(shareLink.id, {
          view_count: 1,
          revoked: true,
          locked_session_id: sessionId,
        });
      } else {
        // Normal multi-view link
        await db.updateShareLink(shareLink.id, {
          view_count: shareLink.view_count + 1
        });
      }
    }

    const images = gallery.type === 'media' ? await db.getGalleryImages(gallery.id) : [];

    // Client watermark identifier components (IP hash, timestamp, session ID)
    const clientIp = req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || '127.0.0.1';
    const watermarkText = gallery.watermark_text || 'CONFIDENTIAL';
    const watermarkData = {
      sessionId: sessionId.slice(-8).toUpperCase(),
      clientHash: Buffer.from(clientIp).toString('base64').slice(0, 6).toUpperCase(),
      timeTag: new Date().toLocaleTimeString('en-US', { hour12: false }),
      watermarkText,
    };

    const response = NextResponse.json({
      success: true,
      gallery: {
        id: gallery.id,
        title: gallery.title,
        type: gallery.type,
        watermarkText,
        images: images.map(img => ({
          id: img.id,
          url: img.blob_url,
          filename: img.filename,
          size_bytes: img.size_bytes,
          mime_type: img.mime_type
        })),
        isProxy: gallery.type === 'proxy',
        targetUrl: gallery.type === 'proxy' && gallery.proxy_target_url
          ? (gallery.proxy_target_url.startsWith('http://') || gallery.proxy_target_url.startsWith('https://')
              ? gallery.proxy_target_url
              : `https://${gallery.proxy_target_url}`)
          : null,
        proxyPath: gallery.type === 'proxy' ? `/api/proxy-site?token=${token}` : null,
      },
      expires_at: shareLink.expires_at,
      single_use: shareLink.single_use,
      isPreview: isCreatorPreview,
      watermarkData,
    });

    if (setSessionCookie) {
      response.cookies.set('oneview_session', sessionId, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60, // 7 days
      });
    }

    return response;
  } catch (err: unknown) {
    console.error('Validation error:', err);
    return NextResponse.json({ success: false, error: (err instanceof Error ? err.message : "Unknown error") || 'Validation error' }, { status: 500 });
  }
}
