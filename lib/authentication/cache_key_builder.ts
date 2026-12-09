import * as crypto from 'crypto';

export enum CacheTokenType {
  ID_TOKEN = 'IdToken',
  MFA_TOKEN = 'MfaToken',
  OAUTH_ACCESS_TOKEN = 'OauthAccessToken',
  OAUTH_REFRESH_TOKEN = 'OauthRefreshToken',
}

const OAUTH_TYPES = new Set<CacheTokenType>([
  CacheTokenType.OAUTH_ACCESS_TOKEN,
  CacheTokenType.OAUTH_REFRESH_TOKEN,
]);

export interface CacheKeyInput {
  tokenType: CacheTokenType;
  snowflakeHost: string;
  oauthIdpUrl?: string;
  username?: string;
  role?: string;
}

/**
 * Normalizes a URL for use as a cache key component.
 *
 * The result must match the cross-driver token cache key rules
 * (`token-cache-key-format.md` §6.1) byte for byte. We work on the raw string
 * and do not use `URL`, because `URL`:
 * - drops an explicit default port (`:443`), which changes the key
 * - cannot parse input without a scheme, such as `host:443`
 * - converts non-ASCII hosts and paths (punycode, percent-encoding)
 * - splits userinfo at the last `@`, while the rules use the first one
 *
 * Steps:
 * 1. Strip the scheme up to and including the first `://`.
 * 2. Drop the query string (from the first `?`) and fragment (from the first `#`).
 * 3. Strip optional userinfo (`user:pass@`) from the authority only (before the
 *    first `/`), preserving `@` in paths.
 * 4. Trim all trailing `/`.
 * 5. Lowercase the entire remainder.
 */
export function normalizeUrl(url: string): string {
  const schemeIdx = url.indexOf('://');
  const afterScheme = schemeIdx >= 0 ? url.slice(schemeIdx + 3) : url;

  const queryIdx = afterScheme.indexOf('?');
  const withoutQuery = queryIdx >= 0 ? afterScheme.slice(0, queryIdx) : afterScheme;

  const fragmentIdx = withoutQuery.indexOf('#');
  const withoutFragment = fragmentIdx >= 0 ? withoutQuery.slice(0, fragmentIdx) : withoutQuery;

  const slashIdx = withoutFragment.indexOf('/');
  const authority = slashIdx >= 0 ? withoutFragment.slice(0, slashIdx) : withoutFragment;
  const path = slashIdx >= 0 ? withoutFragment.slice(slashIdx) : '';

  const atIdx = authority.indexOf('@');
  const cleanAuthority = atIdx >= 0 ? authority.slice(atIdx + 1) : authority;

  return `${cleanAuthority}${path}`.replace(/\/+$/, '').toLowerCase();
}

/**
 * Normalizes a Snowflake identifier for use as a cache key component.
 *
 * In Snowflake, identifiers wrapped in double quotes (`"`) are case-sensitive,
 * while unquoted identifiers are case-insensitive.
 * e.g. `"MyRole"` is kept unchanged, while `MyRole` is lowercased to `myrole`.
 */
export function normalizeIdentifier(id: string): string {
  return id.includes('"') ? id : id.toLowerCase();
}

/**
 * Serializes `keyData` into compact JSON with keys explicitly sorted in
 * ascending lexicographical (Unicode code point) order.
 */
export function serializeCanonicalJson(keyData: Record<string, string>): string {
  const sortedEntries = Object.keys(keyData)
    .sort()
    .map((key) => [key, keyData[key]] as const);
  return JSON.stringify(Object.fromEntries(sortedEntries));
}

/**
 * Builds a versioned, SHA256-hashed cache key from the given inputs.
 *
 * The key format is:
 *   `SnowflakeTokenCache.v2.<TokenType>.<sha256hex>`
 *
 * Return null if user provided input shouldn't be cached.
 */
export function buildCacheKey(input: CacheKeyInput): string | null {
  if (!input.username) {
    return null;
  }
  const snowflake = normalizeUrl(input.snowflakeHost);
  if (!snowflake) {
    return null;
  }

  let keyData: Record<string, string> = {
    snowflake,
    username: normalizeIdentifier(input.username),
  };
  if (OAUTH_TYPES.has(input.tokenType)) {
    const idp = normalizeUrl(input.oauthIdpUrl ?? '');
    if (!idp) {
      return null;
    }
    keyData = { ...keyData, idp, role: input.role ? normalizeIdentifier(input.role) : '' };
  }

  const canonicalJson = serializeCanonicalJson(keyData);
  const hash = crypto.createHash('sha256').update(canonicalJson, 'utf8').digest('hex');
  return `SnowflakeTokenCache.v2.${input.tokenType}.${hash}`;
}
