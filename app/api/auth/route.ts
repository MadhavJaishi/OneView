import { NextRequest, NextResponse } from 'next/server';
import { db, getSupabaseClient } from '@/lib/db';
import { hashCookie, getAuthenticatedUserId } from '@/lib/crypto';
import { validateEmail, validatePassword } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const authCookie = req.cookies.get('oneview_auth')?.value;
  if (!authCookie) {
    return NextResponse.json({ authenticated: false });
  }

  try {
    const user = JSON.parse(Buffer.from(authCookie, 'base64').toString('utf8'));
    return NextResponse.json({ authenticated: true, user });
  } catch {
    return NextResponse.json({ authenticated: false });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, email = '', password = '', guestGalleryIds = [] } = body as {
      action?: string;
      email?: string;
      password?: string;
      guestGalleryIds?: string[];
    };

    if (action === 'logout') {
      const res = NextResponse.json({ success: true, message: 'Logged out' });
      res.cookies.delete('oneview_auth');
      res.cookies.delete('oneview_creator');
      return res;
    }

    if (action === 'merge-guest' || action === 'discard-guest') {
      const authUserId = getAuthenticatedUserId(req.cookies.get('oneview_auth')?.value);
      if (!authUserId) {
        return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
      }
      const creatorCookie = req.cookies.get('oneview_creator')?.value;
      const ids = Array.isArray(guestGalleryIds) ? guestGalleryIds : [];
      let affectedCount = 0;

      if (creatorCookie) {
        const guestCookieHash = hashCookie(creatorCookie);
        if (action === 'merge-guest') {
          affectedCount = await db.claimGuestGalleries(
            guestCookieHash,
            hashCookie(`user:${authUserId}`),
            ids
          );
        } else {
          affectedCount = await db.deleteGuestGalleries(guestCookieHash, ids);
        }
      }

      const res = NextResponse.json({ success: true, affectedCount });
      res.cookies.delete('oneview_creator');
      return res;
    }

    const emailError = validateEmail(email);
    if (emailError) {
      return NextResponse.json({ success: false, error: emailError }, { status: 400 });
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
      return NextResponse.json({ success: false, error: passwordError }, { status: 400 });
    }

    const supabase = await getSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { success: false, error: 'Failed to connect to database: authentication service is not configured.' },
        { status: 503 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();
    const hasServiceRole = Boolean(
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      !process.env.SUPABASE_SERVICE_ROLE_KEY.includes('YOUR_')
    );

    if (action === 'login' && hasServiceRole) {
      const { data: usersPage, error: listError } = await supabase.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });

      if (listError) {
        return NextResponse.json(
          { success: false, error: `Failed to connect to database: ${listError.message}` },
          { status: 503 }
        );
      }

      const existingUser = usersPage?.users?.find(
        u => u.email?.toLowerCase() === normalizedEmail
      );
      if (!existingUser) {
        return NextResponse.json(
          { success: false, error: 'User does not exist. Please sign up first.' },
          { status: 404 }
        );
      }
    }

    const authResult =
      action === 'signup'
        ? hasServiceRole
          ? await supabase.auth.admin.createUser({
              email: normalizedEmail,
              password,
              email_confirm: true,
            })
          : await supabase.auth.signUp({ email: normalizedEmail, password })
        : await supabase.auth.signInWithPassword({ email: normalizedEmail, password });

    if (authResult.error || !authResult.data.user) {
      const errMsg = authResult.error?.message || 'Invalid email or password.';

      if (/fetch|network|timeout|econnrefused|database/i.test(errMsg)) {
        return NextResponse.json(
          { success: false, error: `Failed to connect to database: ${errMsg}` },
          { status: 503 }
        );
      }

      if (action === 'signup' && /already|exists|registered/i.test(errMsg)) {
        return NextResponse.json(
          { success: false, error: 'An account with this email already exists. Please sign in instead.' },
          { status: 409 }
        );
      }

      if (action === 'login' && /invalid login credentials/i.test(errMsg)) {
        return NextResponse.json(
          { success: false, error: hasServiceRole ? 'Incorrect password.' : 'Invalid email or password (or user does not exist).' },
          { status: 401 }
        );
      }

      return NextResponse.json(
        { success: false, error: errMsg },
        { status: action === 'signup' ? 400 : 401 }
      );
    }

    const userData = {
      id: authResult.data.user.id,
      email: authResult.data.user.email || normalizedEmail,
      role: 'creator',
      unlockedAt: new Date().toISOString(),
    };

    // On signup, migrate any guest vaults created in this browser to the new user account
    let migratedCount = 0;
    if (action === 'signup') {
      const creatorCookie = req.cookies.get('oneview_creator')?.value;
      if (creatorCookie) {
        const guestCookieHash = hashCookie(creatorCookie);
        const userCookieHash = hashCookie(`user:${userData.id}`);
        migratedCount = await db.claimGuestGalleries(
          guestCookieHash,
          userCookieHash,
          Array.isArray(guestGalleryIds) ? guestGalleryIds : []
        );
      }
    }

    const cookieVal = Buffer.from(JSON.stringify(userData)).toString('base64');
    const res = NextResponse.json({
      success: true,
      message: action === 'signup' ? 'Account created successfully' : 'Authenticated successfully',
      user: userData,
      migratedCount,
    });

    res.cookies.set('oneview_auth', cookieVal, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });

    return res;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Auth failure';
    const isDbError = /database|supabase|fetch|timeout|econnrefused/i.test(message);
    return NextResponse.json(
      { success: false, error: message },
      { status: isDbError ? 503 : 500 }
    );
  }
}
