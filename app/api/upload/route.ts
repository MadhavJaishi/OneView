import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { storage } from '@/lib/storage';
import { generateSecureSeed, generateShortCode, generateCreatorCookie, hashCookie, getAuthenticatedUserId } from '@/lib/crypto';
import { bakeServerWatermark } from '@/lib/watermark';

async function checkIframeEmbeddable(
  rawUrl: string,
  requestOrigin: string
): Promise<{ allowed: boolean; reason?: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      return { allowed: false, reason: 'Only HTTP and HTTPS URLs are supported for Masked Web Tunnel.' };
    }
  } catch {
    return { allowed: false, reason: 'Please enter a valid website URL.' };
  }

  try {
    const fetchHeaders = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
    };

    let res = await fetch(parsed.toString(), {
      method: 'HEAD',
      headers: fetchHeaders,
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
    });

    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await fetch(parsed.toString(), {
        method: 'GET',
        headers: fetchHeaders,
        redirect: 'follow',
        signal: AbortSignal.timeout(5000),
      });
    }

    const xFrameOptions = (res.headers.get('x-frame-options') || '').trim().toUpperCase();
    if (xFrameOptions === 'DENY' || xFrameOptions === 'SAMEORIGIN') {
      return {
        allowed: false,
        reason: `Cannot create link: ${parsed.hostname} blocks iframe embedding (X-Frame-Options: ${xFrameOptions}).`,
      };
    }

    const csp = res.headers.get('content-security-policy') || '';
    const frameAncestorsMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
    if (frameAncestorsMatch && frameAncestorsMatch[1]) {
      const directive = frameAncestorsMatch[1].trim().toLowerCase();
      const tokens = directive.split(/\s+/);
      const allowsAll = tokens.includes('*') || tokens.includes('https:') || tokens.includes('http:');
      const allowsOrigin = requestOrigin ? tokens.includes(requestOrigin.toLowerCase()) : false;

      if (!allowsAll && !allowsOrigin) {
        return {
          allowed: false,
          reason: `Cannot create link: ${parsed.hostname} restricts iframe embedding via Content-Security-Policy (frame-ancestors).`,
        };
      }
    }

    return { allowed: true };
  } catch {
    return {
      allowed: false,
      reason: `Cannot connect to ${parsed.hostname}. Please verify the website is reachable and permits embedding.`,
    };
  }
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const type = (formData.get('type') as 'media' | 'proxy') || 'media';
    const title = (formData.get('title') as string) || (type === 'proxy' ? 'Stealth Web Proxy' : 'Confidential Vault');
    const rawProxyUrl = (formData.get('proxyTargetUrl') as string) || '';
    let proxyTargetUrl = rawProxyUrl.trim();
    if (proxyTargetUrl && !proxyTargetUrl.startsWith('http://') && !proxyTargetUrl.startsWith('https://')) {
      proxyTargetUrl = 'https://' + proxyTargetUrl;
    }
    const watermarkText = (formData.get('watermarkText') as string) || 'CONFIDENTIAL';
    const watermarkEnabled = formData.get('watermarkEnabled') !== 'false';
    const rawHours = parseInt((formData.get('hours') as string) || '24', 10);
    const singleUse = formData.get('singleUse') === 'true';

    // Validate iframe embeddability before creating any database record for proxy mode
    if (type === 'proxy') {
      if (!proxyTargetUrl) {
        return NextResponse.json(
          { success: false, error: 'Target URL is required for Masked Web Tunnel.' },
          { status: 400 }
        );
      }
      const embedCheck = await checkIframeEmbeddable(proxyTargetUrl, req.nextUrl.origin);
      if (!embedCheck.allowed) {
        return NextResponse.json(
          { success: false, error: embedCheck.reason },
          { status: 422 }
        );
      }
    }

    // Check if user is logged in via oneview_auth cookie
    const authCookie = req.cookies.get('oneview_auth')?.value;
    const isAuthenticated = Boolean(authCookie);

    // Guest restrictions: Max 24 hours (cannot use 7 days), restricted to single-use
    let hours = rawHours;
    if (!isAuthenticated) {
      if (hours > 24) {
        hours = 24; // Force maximum 24h cap for unauthenticated guests
      }
    }

    // Cookie management for Ownership Tracking
    const userId = getAuthenticatedUserId(authCookie);
    let creatorCookie = req.cookies.get('oneview_creator')?.value;
    let setCookieHeader = false;
    if (!creatorCookie) {
      creatorCookie = generateCreatorCookie();
      setCookieHeader = true;
    }
    const cookieHash = hashCookie(userId ? `user:${userId}` : creatorCookie);

    // Expiration timestamp
    const boundedHours = Math.max(1, Math.min(168, isNaN(hours) ? 24 : hours));
    const expiresAt = new Date(Date.now() + boundedHours * 60 * 60 * 1000).toISOString();

    // 1. Create Gallery record
    const gallery = await db.createGallery({
      creator_cookie_hash: cookieHash,
      title,
      type,
      proxy_target_url: type === 'proxy' ? proxyTargetUrl : null,
      watermark_text: watermarkText,
    });

    // 2. Ingest Media files if media type
    const storedImages = [];
    if (type === 'media') {
      const files = formData.getAll('files') as File[];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file || typeof file === 'string') continue;
        const arrayBuffer = await file.arrayBuffer();
        let buffer = Buffer.from(arrayBuffer);
        let mimeType = file.type || 'image/png';

        // Server-Side Watermark Baking:
        // Bake the watermark directly into the image pixel data before storing.
        // The unwatermarked image never touches the database or client.
        if (watermarkEnabled) {
          const baked = await bakeServerWatermark(buffer, watermarkText || 'RESTRICTED VIEW', mimeType);
          buffer = Buffer.from(baked.buffer);
          mimeType = baked.mimeType;
        }

        const blobUrl = await storage.put(file.name || `image-${i}.png`, buffer, mimeType);

        const imageRecord = await db.addGalleryImage(gallery.id, {
          blob_url: blobUrl,
          filename: file.name || `image-${i}`,
          mime_type: mimeType,
          size_bytes: buffer.length,
          sort_order: i,
        });
        storedImages.push(imageRecord);
      }
    }

    // 3. Generate Secure Seed & Short Code
    const secureSeed = generateSecureSeed();
    const shortCode = generateShortCode();

    const shareLink = await db.createShareLink({
      gallery_id: gallery.id,
      secure_seed: secureSeed,
      short_code: shortCode,
      expires_at: expiresAt,
      single_use: singleUse,
    });

    const response = NextResponse.json({
      success: true,
      gallery: {
        id: gallery.id,
        title: gallery.title,
        type: gallery.type,
        created_at: gallery.created_at,
        images_count: storedImages.length,
      },
      shareLink: {
        short_code: shareLink.short_code,
        secure_seed: shareLink.secure_seed,
        expires_at: shareLink.expires_at,
        single_use: shareLink.single_use,
        short_url: `/v/${shareLink.short_code}`,
        seed_url: `/v/seed/${shareLink.secure_seed}`,
      },
      watermark: {
        text: watermarkText,
        enabled: watermarkEnabled,
      }
    });

    if (setCookieHeader) {
      response.cookies.set('oneview_creator', creatorCookie, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 365 * 24 * 60 * 60,
      });
    }

    return response;
  } catch (error: unknown) {
    console.error('Error during upload:', error);
    return NextResponse.json({ success: false, error: (error instanceof Error ? error.message : "Unknown error") || 'Upload processing failed' }, { status: 500 });
  }
}
