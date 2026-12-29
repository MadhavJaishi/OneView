import crypto from 'crypto';

// Types
export interface Gallery {
  id: string;
  created_at: string;
  creator_cookie_hash: string;
  title: string;
  type: 'media' | 'proxy';
  proxy_target_url?: string | null;
  watermark_text?: string;
  is_deleted: boolean;
}

export interface GalleryImage {
  id: string;
  gallery_id: string;
  blob_url: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  sort_order: number;
  created_at: string;
}

export interface ShareLink {
  id: string;
  gallery_id: string;
  secure_seed: string;
  short_code: string;
  expires_at: string;
  single_use: boolean;
  locked_session_id?: string | null;
  view_count: number;
  revoked: boolean;
  created_at: string;
}

export interface CompleteGallery extends Gallery {
  images: GalleryImage[];
  share_link?: ShareLink;
}

// In-Memory / File Persistent Mock store for local development without credentials
class LocalStore {
  galleries: Map<string, Gallery> = new Map();
  galleryImages: Map<string, GalleryImage[]> = new Map();
  shareLinks: Map<string, ShareLink> = new Map();

  constructor() {
    // Persistent if possible or memory state
  }

  createGallery(data: Omit<Gallery, 'id' | 'created_at' | 'is_deleted'>): Gallery {
    const id = crypto.randomUUID();
    const gallery: Gallery = {
      id,
      created_at: new Date().toISOString(),
      creator_cookie_hash: data.creator_cookie_hash,
      title: data.title || 'Untitled Vault',
      type: data.type,
      proxy_target_url: data.proxy_target_url || null,
      watermark_text: data.watermark_text || 'RESTRICTED VIEW',
      is_deleted: false,
    };
    this.galleries.set(id, gallery);
    this.galleryImages.set(id, []);
    return gallery;
  }

  addImage(gallery_id: string, img: Omit<GalleryImage, 'id' | 'created_at' | 'gallery_id'>): GalleryImage {
    const id = crypto.randomUUID();
    const newImage: GalleryImage = {
      id,
      gallery_id,
      blob_url: img.blob_url,
      filename: img.filename,
      mime_type: img.mime_type,
      size_bytes: img.size_bytes,
      sort_order: img.sort_order || 0,
      created_at: new Date().toISOString(),
    };
    const list = this.galleryImages.get(gallery_id) || [];
    list.push(newImage);
    this.galleryImages.set(gallery_id, list);
    return newImage;
  }

  createShareLink(link: Omit<ShareLink, 'id' | 'created_at' | 'view_count' | 'revoked'>): ShareLink {
    const id = crypto.randomUUID();
    const newLink: ShareLink = {
      id,
      gallery_id: link.gallery_id,
      secure_seed: link.secure_seed,
      short_code: link.short_code,
      expires_at: link.expires_at,
      single_use: link.single_use,
      locked_session_id: link.locked_session_id || null,
      view_count: 0,
      revoked: false,
      created_at: new Date().toISOString(),
    };
    this.shareLinks.set(newLink.short_code, newLink);
    this.shareLinks.set(newLink.secure_seed, newLink);
    return newLink;
  }

  getShareLinkByToken(token: string): ShareLink | null {
    return this.shareLinks.get(token) || null;
  }

  updateShareLink(short_code: string, updates: Partial<ShareLink>): ShareLink | null {
    const existing = this.shareLinks.get(short_code);
    if (!existing) return null;
    const updated = { ...existing, ...updates };
    this.shareLinks.set(existing.short_code, updated);
    this.shareLinks.set(existing.secure_seed, updated);
    return updated;
  }

  getGallery(id: string): Gallery | null {
    const g = this.galleries.get(id);
    if (!g || g.is_deleted) return null;
    return g;
  }

  getGalleryImages(gallery_id: string): GalleryImage[] {
    return (this.galleryImages.get(gallery_id) || []).sort((a, b) => a.sort_order - b.sort_order);
  }

  getGalleriesByCreator(cookieHash: string): CompleteGallery[] {
    const results: CompleteGallery[] = [];
    for (const g of this.galleries.values()) {
      if (g.creator_cookie_hash === cookieHash && !g.is_deleted) {
        // find share link
        let foundLink: ShareLink | undefined;
        for (const l of this.shareLinks.values()) {
          if (l.gallery_id === g.id) {
            foundLink = l;
            break;
          }
        }
        results.push({
          ...g,
          images: this.getGalleryImages(g.id),
          share_link: foundLink,
        });
      }
    }
    return results.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  deleteGallery(id: string): boolean {
    const g = this.galleries.get(id);
    if (!g) return false;
    // Hard delete - erase completely from store
    this.galleries.delete(id);
    this.galleryImages.delete(id);
    for (const [key, link] of Array.from(this.shareLinks.entries())) {
      if (link.gallery_id === id) {
        this.shareLinks.delete(key);
      }
    }
    return true;
  }

  revokeGallery(id: string): boolean {
    const g = this.galleries.get(id);
    if (!g) return false;
    for (const link of this.shareLinks.values()) {
      if (link.gallery_id === id) {
        link.revoked = true;
      }
    }
    return true;
  }

  restoreGallery(id: string, extensionHours: number = 24): ShareLink | null {
    const g = this.galleries.get(id);
    if (!g) return null;
    const newExpiresAt = new Date(Date.now() + extensionHours * 60 * 60 * 1000).toISOString();
    let updatedLink: ShareLink | null = null;
    for (const link of this.shareLinks.values()) {
      if (link.gallery_id === id) {
        link.revoked = false;
        link.expires_at = newExpiresAt;
        link.view_count = 0; // reset consumption for single-use
        updatedLink = link;
      }
    }
    return updatedLink;
  }
}

// Global singleton to survive Next.js fast-refresh during dev
declare global {
  var __oneview_store__: LocalStore | undefined;
}

const localStore = global.__oneview_store__ ?? new LocalStore();
if (process.env.NODE_ENV !== 'production') {
  global.__oneview_store__ = localStore;
}

// Helper checking if Supabase credentials are configured and valid
export const hasSupabaseConfig = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ].find(k => Boolean(k && !k.includes('YOUR_URL') && !k.includes('YOUR_')));

  return Boolean(url && key && !url.includes('YOUR_URL') && !url.includes('YOUR_'));
};

export const getSupabaseClient = async () => {
  if (!hasSupabaseConfig()) return null;
  const { createClient } = await import('@supabase/supabase-js');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ].find(k => Boolean(k && !k.includes('YOUR_URL') && !k.includes('YOUR_')))!;

  return createClient(url, key, { auth: { persistSession: false } });
};

// Unified Data Access Layer
export const db = {
  async createGallery(data: Omit<Gallery, 'id' | 'created_at' | 'is_deleted'>): Promise<Gallery> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: row, error } = await supabase
        .from('galleries')
        .insert([{
          creator_cookie_hash: data.creator_cookie_hash,
          title: data.title || 'Untitled Vault',
          type: data.type,
          proxy_target_url: data.proxy_target_url || null,
        }])
        .select()
        .single();
      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }
      return row;
    }
    return localStore.createGallery(data);
  },

  async addGalleryImage(gallery_id: string, img: Omit<GalleryImage, 'id' | 'created_at' | 'gallery_id'>): Promise<GalleryImage> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: row, error } = await supabase
        .from('gallery_images')
        .insert([{
          gallery_id,
          blob_url: img.blob_url,
          filename: img.filename,
          mime_type: img.mime_type,
          size_bytes: img.size_bytes,
          sort_order: img.sort_order || 0,
        }])
        .select()
        .single();
      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }
      return row;
    }
    return localStore.addImage(gallery_id, img);
  },

  async createShareLink(link: Omit<ShareLink, 'id' | 'created_at' | 'view_count' | 'revoked'>): Promise<ShareLink> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: row, error } = await supabase
        .from('share_links')
        .insert([{
          gallery_id: link.gallery_id,
          secure_seed: link.secure_seed,
          short_code: link.short_code,
          expires_at: link.expires_at,
          single_use: link.single_use,
          locked_session_id: link.locked_session_id || null,
        }])
        .select()
        .single();
      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }
      return row;
    }
    return localStore.createShareLink(link);
  },

  async getShareLinkByToken(token: string): Promise<ShareLink | null> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: row } = await supabase
        .from('share_links')
        .select('*')
        .or(`short_code.eq.${token},secure_seed.eq.${token}`)
        .maybeSingle();
      if (row) return row;
    }
    return localStore.getShareLinkByToken(token);
  },

  async updateShareLink(id: string, updates: Partial<ShareLink>): Promise<ShareLink | null> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: row } = await supabase
        .from('share_links')
        .update(updates)
        .eq('id', id)
        .select()
        .maybeSingle();
      if (row) return row;
    }
    // Update by ID in local store
    for (const [code, item] of localStore.shareLinks.entries()) {
      if (item.id === id) {
        return localStore.updateShareLink(code, updates);
      }
    }
    return null;
  },

  async getGallery(id: string): Promise<Gallery | null> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: row } = await supabase
        .from('galleries')
        .select('*')
        .eq('id', id)
        .eq('is_deleted', false)
        .maybeSingle();
      if (row) return row;
    }
    return localStore.getGallery(id);
  },

  async getGalleryImages(gallery_id: string): Promise<GalleryImage[]> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data: rows } = await supabase
        .from('gallery_images')
        .select('*')
        .eq('gallery_id', gallery_id)
        .order('sort_order', { ascending: true });
      if (rows) return rows;
    }
    return localStore.getGalleryImages(gallery_id);
  },

  async getGalleriesByCreator(cookieHash: string): Promise<CompleteGallery[]> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      // 1 single lightning-fast join query instead of N sequential requests
      // Excludes heavy blob_url payloads (only fetches image IDs for count)
      const { data: galleries, error } = await supabase
        .from('galleries')
        .select(`
          *,
          share_links (*),
          gallery_images (id, filename, sort_order)
        `)
        .eq('creator_cookie_hash', cookieHash)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(`Database error: ${error.message}`);
      } else if (galleries) {
        return galleries.map((g: Gallery & { gallery_images?: GalleryImage[]; share_links?: ShareLink[] | ShareLink | null }) => ({
          ...g,
          images: g.gallery_images || [],
          share_link: Array.isArray(g.share_links) ? g.share_links[0] : g.share_links || undefined,
        }));
      }
    }
    return localStore.getGalleriesByCreator(cookieHash);
  },

  async claimGuestGalleries(guestCookieHash: string, userCookieHash: string, galleryIds: string[]): Promise<number> {
    if (!guestCookieHash || !userCookieHash) return 0;

    const supabase = await getSupabaseClient();
    if (supabase) {
      let query = supabase
        .from('galleries')
        .update({ creator_cookie_hash: userCookieHash })
        .eq('creator_cookie_hash', guestCookieHash)
        .eq('is_deleted', false);

      if (galleryIds.length > 0) {
        query = query.in('id', galleryIds);
      }

      const { data, error } = await query.select('id');
      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }
      return data?.length || 0;
    }

    let count = 0;
    for (const g of localStore.galleries.values()) {
      const matchesId = galleryIds.length === 0 || galleryIds.includes(g.id);
      if (g.creator_cookie_hash === guestCookieHash && !g.is_deleted && matchesId) {
        g.creator_cookie_hash = userCookieHash;
        count++;
      }
    }
    return count;
  },

  async deleteGuestGalleries(guestCookieHash: string, galleryIds: string[]): Promise<number> {
    if (!guestCookieHash) return 0;

    const supabase = await getSupabaseClient();
    if (supabase) {
      let query = supabase
        .from('galleries')
        .delete()
        .eq('creator_cookie_hash', guestCookieHash);

      if (galleryIds.length > 0) {
        query = query.in('id', galleryIds);
      }

      const { data, error } = await query.select('id');
      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }
      return data?.length || 0;
    }

    let count = 0;
    for (const g of Array.from(localStore.galleries.values())) {
      const matchesId = galleryIds.length === 0 || galleryIds.includes(g.id);
      if (g.creator_cookie_hash === guestCookieHash && matchesId) {
        if (localStore.deleteGallery(g.id)) {
          count++;
        }
      }
    }
    return count;
  },

  async deleteGallery(id: string, cookieHash: string): Promise<boolean> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      // Hard delete from supabase: cascades to gallery_images and share_links
      const { data, error } = await supabase
        .from('galleries')
        .delete()
        .eq('id', id)
        .eq('creator_cookie_hash', cookieHash)
        .select('id');
      if (error) {
        throw new Error(`Database error: ${error.message}`);
      }
      return Boolean(data && data.length > 0);
    }
    const gallery = localStore.getGallery(id);
    if (gallery && gallery.creator_cookie_hash === cookieHash) {
      return localStore.deleteGallery(id);
    }
    return false;
  },

  async revokeGallery(id: string, cookieHash: string): Promise<boolean> {
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { error } = await supabase
        .from('share_links')
        .update({ revoked: true })
        .eq('gallery_id', id);
      if (!error) {
        return true;
      }
    }
    const gallery = localStore.getGallery(id);
    if (gallery && gallery.creator_cookie_hash === cookieHash) {
      return localStore.revokeGallery(id);
    }
    return false;
  },

  async restoreGallery(id: string, cookieHash: string, extensionHours: number = 24): Promise<ShareLink | null> {
    const newExpiresAt = new Date(Date.now() + extensionHours * 60 * 60 * 1000).toISOString();
    const supabase = await getSupabaseClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('share_links')
        .update({
          revoked: false,
          expires_at: newExpiresAt,
          view_count: 0,
        })
        .eq('gallery_id', id)
        .select()
        .maybeSingle();
      if (!error && data) {
        return data;
      }
    }
    const gallery = localStore.getGallery(id);
    if (gallery && gallery.creator_cookie_hash === cookieHash) {
      return localStore.restoreGallery(id, extensionHours);
    }
    return null;
  }
};
