import type { Context } from 'hono';
import type { AccountStatus, TherapistProfile, UserRole } from '../shared/types';
import type { Env } from './types';

export const SESSION_COOKIE_NAME = 'cairn_session';

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  exp: number;
}

export async function deterministicUuidFromKey(input: string): Promise<string> {
  const data = new TextEncoder().encode(`cairn-clinical:${input}`);
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  hash[6] = (hash[6] & 0x0f) | 0x40;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export async function hashPassword(password: string, existingSalt?: string): Promise<string> {
  const salt =
    existingSalt ||
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, '0')
    ).join('');
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: new TextEncoder().encode(salt),
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  const hashHex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hashHex}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt] = stored.split(':');
  if (!salt) return false;
  const candidate = await hashPassword(password, salt);
  if (candidate.length !== stored.length) return false;
  const a = new TextEncoder().encode(candidate);
  const b = new TextEncoder().encode(stored);
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

function getSigningSecret(env: Env): string {
  const configured = env.SESSION_SECRET?.trim();
  if (configured) return configured;
  // Fallback derived from non-public runtime keys so local dev works without extra setup
  return `dev-session-secret:${env.DEEPGRAM_API_KEY || env.AI_GATEWAY_API_KEY || 'local-cairn'}`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signSessionToken(
  userId: string,
  role: UserRole,
  env: Env,
  ttlSeconds = 60 * 60 * 24 * 7
): Promise<string> {
  const payload: AuthTokenPayload = {
    sub: userId,
    role,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const key = await importHmacKey(getSigningSecret(env));
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64));
  return `${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifySessionToken(
  token: string,
  env: Env
): Promise<AuthTokenPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const key = await importHmacKey(getSigningSecret(env));
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      new TextEncoder().encode(payloadB64)
    );
    if (!valid) return null;

    const payload = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payloadB64))
    ) as AuthTokenPayload;
    if (!payload.sub || !payload.role || typeof payload.exp !== 'number') return null;
    if (payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function extractCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) {
      return decodeURIComponent(rest.join('='));
    }
  }
  return null;
}

export function buildSessionCookieHeader(token: string, isHttps: boolean): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function buildClearCookieHeader(isHttps: boolean): string {
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (isHttps) attrs.push('Secure');
  return attrs.join('; ');
}

export function mapUserRow(row: Record<string, unknown>): TherapistProfile {
  const roleRaw = String(row.role || 'therapist');
  const role: UserRole =
    roleRaw === 'admin' || roleRaw === 'supervisor' ? roleRaw : 'therapist';
  const statusRaw = String(row.status || 'active');
  const status: AccountStatus =
    statusRaw === 'inactive' || statusRaw === 'invited' ? statusRaw : 'active';

  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    name: String(row.name),
    role,
    status,
    pictureUrl: row.picture_url ? String(row.picture_url) : null,
    trainingLevel: row.training_level ? String(row.training_level) : null,
    focusArea: row.focus_area ? String(row.focus_area) : null,
    authProvider: row.auth_provider === 'google' ? 'google' : 'profile',
    createdAt: row.created_at ? String(row.created_at) : undefined,
    lastLoginAt: row.last_login_at ? String(row.last_login_at) : undefined,
  };
}

export async function resolveAuthenticatedUser(
  c: Context<{ Bindings: Env; Variables: { workspaceId: string; user: TherapistProfile | null } }>
): Promise<TherapistProfile | null> {
  const authHeader = c.req.header('Authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const cookieToken = extractCookie(c.req.header('Cookie'), SESSION_COOKIE_NAME);
  const token = bearerToken || cookieToken;
  if (!token) return null;

  const payload = await verifySessionToken(token, c.env);
  if (!payload) return null;

  const row = await c.env.DB.prepare(`SELECT * FROM therapists WHERE id = ?`)
    .bind(payload.sub)
    .first<Record<string, unknown>>();
  if (!row) return null;

  const user = mapUserRow(row);
  if (user.status === 'inactive') return null;
  return user;
}

export async function isSupervisorOf(
  db: D1Database,
  supervisorId: string,
  therapistId: string
): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT id FROM supervisor_therapist_assignments
       WHERE supervisor_id = ? AND therapist_id = ? AND is_active = 1
       LIMIT 1`
    )
    .bind(supervisorId, therapistId)
    .first<{ id: string }>();
  return Boolean(row);
}

export async function canAccessTherapistRecord(
  db: D1Database,
  actor: TherapistProfile,
  targetTherapistId: string
): Promise<boolean> {
  if (actor.role === 'admin') return true;
  if (actor.id === targetTherapistId) return true;
  if (actor.role === 'supervisor') {
    return isSupervisorOf(db, actor.id, targetTherapistId);
  }
  return false;
}

export async function canAccessSessionRecord(
  db: D1Database,
  actor: TherapistProfile,
  sessionRow: { workspace_id: string; therapist_id: string | null }
): Promise<boolean> {
  if (actor.role === 'admin') return true;
  const ownerId = sessionRow.therapist_id || sessionRow.workspace_id;
  if (ownerId === actor.id || sessionRow.workspace_id === actor.id) return true;
  if (actor.role === 'supervisor' && ownerId) {
    return isSupervisorOf(db, actor.id, ownerId);
  }
  return false;
}

export async function recordAuditLog(
  db: D1Database,
  actor: { id: string; role: UserRole },
  action: string,
  targetType: string,
  targetId: string,
  details: Record<string, unknown> = {}
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      crypto.randomUUID(),
      actor.id,
      actor.role,
      action,
      targetType,
      targetId,
      JSON.stringify(details),
      new Date().toISOString()
    )
    .run();
}

export async function createNotification(
  db: D1Database,
  userId: string,
  type: string,
  title: string,
  body: string,
  linkView: string | null = null,
  linkId: string | null = null
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, link_view, link_id, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .bind(crypto.randomUUID(), userId, type, title, body, linkView, linkId, new Date().toISOString())
    .run();
}
