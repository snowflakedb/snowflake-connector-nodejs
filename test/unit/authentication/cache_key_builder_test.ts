import assert from 'assert';
import * as crypto from 'crypto';
import {
  buildCacheKey,
  normalizeIdentifier,
  normalizeUrl,
  serializeCanonicalJson,
  CacheTokenType,
} from '../../../lib/authentication/cache_key_builder';

describe('cache_key_builder', () => {
  describe('normalizeUrl', () => {
    const cases: { name: string; input: string; expected: string }[] = [
      {
        name: 'strips scheme and lowercases host, explicit port 443, and path',
        input: 'https://login.microsoftonline.com:443/tenant-id/oauth2/v2.0',
        expected: 'login.microsoftonline.com:443/tenant-id/oauth2/v2.0',
      },
      {
        name: 'omits root path for bare host',
        input: 'https://myorg-myaccount.privatelink.snowflakecomputing.com',
        expected: 'myorg-myaccount.privatelink.snowflakecomputing.com',
      },
      {
        name: 'trims trailing slashes on root and non-root paths',
        input: 'https://idp.example.com/oauth/token///',
        expected: 'idp.example.com/oauth/token',
      },
      {
        name: 'strips userinfo from authority only and lowercases path',
        input: 'https://user:pass@host.example.com/Path',
        expected: 'host.example.com/path',
      },
      {
        name: 'strips userinfo when URL has no path',
        input: 'https://user:pass@host.example.com',
        expected: 'host.example.com',
      },
      {
        name: 'strips userinfo at first @ in authority (matching sf_core split_once)',
        input: 'https://user:name@extra@host.example.com/path',
        expected: 'extra@host.example.com/path',
      },
      {
        name: 'strips userinfo and preserves explicit port 443 and @ in path',
        input: 'https://user:pass@host.example.com:443/oauth/@handle/token/',
        expected: 'host.example.com:443/oauth/@handle/token',
      },
      {
        name: 'preserves @ sign inside the URL path',
        input: 'https://host.example.com/oauth/@handle/token',
        expected: 'host.example.com/oauth/@handle/token',
      },
      {
        name: 'drops query string and fragment before stripping userinfo',
        input: 'https://Host.Example.COM/oauth/token?redirect=https://u@other/p#frag',
        expected: 'host.example.com/oauth/token',
      },
      {
        name: 'drops fragment-only @ without mistaking it for userinfo',
        input: 'https://Host.Example.COM/oauth/token#section@user',
        expected: 'host.example.com/oauth/token',
      },
      {
        name: 'lowercases bare host without scheme',
        input: 'MYORG-MYACCOUNT.SNOWFLAKECOMPUTING.COM/',
        expected: 'myorg-myaccount.snowflakecomputing.com',
      },
    ];

    cases.forEach(({ name, input, expected }) => {
      it(name, () => {
        assert.strictEqual(normalizeUrl(input), expected);
      });
    });
  });

  describe('normalizeIdentifier', () => {
    const cases: { name: string; input: string; expected: string }[] = [
      {
        name: 'lowercases plain identifier with no double quotes',
        input: 'user@domain.com',
        expected: 'user@domain.com',
      },
      {
        name: 'lowercases all-uppercase unquoted identifier',
        input: 'USER@DOMAIN.COM',
        expected: 'user@domain.com',
      },
      {
        name: 'keeps value unchanged when it contains double quotes (starts with quote)',
        input: '"First Last"@domain.com',
        expected: '"First Last"@domain.com',
      },
      {
        name: 'keeps value unchanged when double quote is not at position 0',
        input: 'prefix-"segment"',
        expected: 'prefix-"segment"',
      },
      {
        name: 'keeps value unchanged when it contains double quotes (role with quoted segment)',
        input: '"Analyst Role With Spaces":north_america:prod:readonly',
        expected: '"Analyst Role With Spaces":north_america:prod:readonly',
      },
      {
        name: 'keeps SQL-escaped double quotes verbatim',
        input: '"Foo""Bar":baz',
        expected: '"Foo""Bar":baz',
      },
      {
        name: 'lowercases plain role without double quotes',
        input: 'ANALYST_ROLE',
        expected: 'analyst_role',
      },
      {
        name: 'empty string returns empty string',
        input: '',
        expected: '',
      },
    ];

    cases.forEach(({ name, input, expected }) => {
      it(name, () => {
        assert.strictEqual(normalizeIdentifier(input), expected);
      });
    });
  });

  describe('serializeCanonicalJson', () => {
    it('sorts keys lexicographically regardless of insertion order', () => {
      const unsorted = {
        username: 'user',
        snowflake: 'sf.example.com',
        role: 'role',
        idp: 'idp.example.com',
      };
      assert.strictEqual(
        serializeCanonicalJson(unsorted),
        '{"idp":"idp.example.com","role":"role","snowflake":"sf.example.com","username":"user"}',
      );
    });

    it('escapes quotes, backslashes, and control characters while keeping UTF-8 and HTML chars unescaped', () => {
      const json = serializeCanonicalJson({
        snowflake: 'sf.example.com',
        username: '"First\\Last"\t<user>&üser',
      });
      assert.strictEqual(
        json,
        '{"snowflake":"sf.example.com","username":"\\"First\\\\Last\\"\\t<user>&üser"}',
      );
    });
  });

  describe('buildCacheKey', () => {
    it('matches cross-driver Golden Vector A (OAuth / OauthAccessToken)', () => {
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
          oauthIdpUrl: 'https://login.microsoftonline.com:443/tenant-id/oauth2/v2.0',
          snowflakeHost: 'https://myorg-myaccount.privatelink.snowflakecomputing.com',
          username: '"First Last"@long-corporate-domain.example.com',
          role: '"Analyst Role With Spaces":north_america:prod:readonly',
        }),
        'SnowflakeTokenCache.v2.OauthAccessToken.741b6d66d252666d6821bfd19e0151511cf4efdaaeba2b3c87673aa4de6d2c0b',
      );
    });

    it('matches cross-driver Golden Vector B (MFA / MfaToken)', () => {
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.MFA_TOKEN,
          snowflakeHost: 'https://myorg-myaccount.privatelink.snowflakecomputing.com',
          username: '"First Last"@long-corporate-domain.example.com',
        }),
        'SnowflakeTokenCache.v2.MfaToken.10c5dde84bb8f584c0df06ea826d418c4f580e08f9db10187c0cb5e2a732a0d6',
      );
    });

    it('OAuth key changes when snowflake host or explicit port changes', () => {
      const base = {
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
        oauthIdpUrl: 'idp.snowflakecomputing.com',
        username: 'user',
      };
      const key1 = buildCacheKey({ ...base, snowflakeHost: 'account1.snowflakecomputing.com' });
      const key2 = buildCacheKey({ ...base, snowflakeHost: 'account2.snowflakecomputing.com' });
      const keyPort443 = buildCacheKey({
        ...base,
        snowflakeHost: 'account1.snowflakecomputing.com:443',
      });
      const keyPort8443 = buildCacheKey({
        ...base,
        snowflakeHost: 'account1.snowflakecomputing.com:8443',
      });
      assert.notStrictEqual(key1, key2);
      assert.notStrictEqual(key1, keyPort443);
      assert.notStrictEqual(keyPort443, keyPort8443);
    });

    it('OAuth key changes when idp URL changes', () => {
      const base = {
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
      };
      const key1 = buildCacheKey({
        ...base,
        oauthIdpUrl: 'https://sso.example.com/realms/prod/token',
      });
      const key2 = buildCacheKey({
        ...base,
        oauthIdpUrl: 'https://sso.example.com/realms/dev/token',
      });
      assert.notStrictEqual(key1, key2);
    });

    it('OAuth key changes when role changes', () => {
      const base = {
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
        oauthIdpUrl: 'idp.snowflakecomputing.com',
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
      };
      const key1 = buildCacheKey({ ...base, role: 'role_a' });
      const key2 = buildCacheKey({ ...base, role: 'role_b' });
      assert.notStrictEqual(key1, key2);
    });

    it('OAuth key serializes "role":"" when role is omitted or empty string', () => {
      const base = {
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
        oauthIdpUrl: 'https://idp.snowflakecomputing.com/oauth/token',
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
      };
      const expectedJson =
        '{"idp":"idp.snowflakecomputing.com/oauth/token","role":"","snowflake":"account.snowflakecomputing.com","username":"user"}';
      const expectedHash = crypto.createHash('sha256').update(expectedJson, 'utf8').digest('hex');
      const expectedKey = `SnowflakeTokenCache.v2.OauthAccessToken.${expectedHash}`;

      const keyOmitted = buildCacheKey(base);
      const keyEmpty = buildCacheKey({ ...base, role: '' });
      assert.strictEqual(keyOmitted, expectedKey);
      assert.strictEqual(keyEmpty, expectedKey);
    });

    it('different token types produce different keys, sharing digest within same flow family', () => {
      const mfaBase = {
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
      };
      const idKey = buildCacheKey({ ...mfaBase, tokenType: CacheTokenType.ID_TOKEN });
      const mfaKey = buildCacheKey({ ...mfaBase, tokenType: CacheTokenType.MFA_TOKEN });
      assert.notStrictEqual(idKey, mfaKey);
      assert.strictEqual(idKey?.split('.')[3], mfaKey?.split('.')[3]);

      const oauthBase = {
        oauthIdpUrl: 'https://idp.snowflakecomputing.com/oauth/token',
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
      };
      const accessKey = buildCacheKey({
        ...oauthBase,
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
      });
      const refreshKey = buildCacheKey({
        ...oauthBase,
        tokenType: CacheTokenType.OAUTH_REFRESH_TOKEN,
      });
      assert.notStrictEqual(accessKey, refreshKey);
      assert.strictEqual(accessKey?.split('.')[3], refreshKey?.split('.')[3]);
      assert.notStrictEqual(mfaKey?.split('.')[3], accessKey?.split('.')[3]);
    });

    it('returns null when username is empty or missing', () => {
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.ID_TOKEN,
          snowflakeHost: 'host.snowflakecomputing.com',
          username: '',
        }),
        null,
      );
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.ID_TOKEN,
          snowflakeHost: 'host.snowflakecomputing.com',
        }),
        null,
      );
    });

    it('returns null when snowflakeHost is empty or normalizes to empty', () => {
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.ID_TOKEN,
          snowflakeHost: '',
          username: 'user',
        }),
        null,
      );
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.ID_TOKEN,
          snowflakeHost: 'https:///',
          username: 'user',
        }),
        null,
      );
    });

    it('returns null for OAuth token type when oauthIdpUrl is missing or normalizes to empty', () => {
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
          snowflakeHost: 'host.snowflakecomputing.com',
          username: 'user',
        }),
        null,
      );
      assert.strictEqual(
        buildCacheKey({
          tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
          oauthIdpUrl: 'https:///',
          snowflakeHost: 'host.snowflakecomputing.com',
          username: 'user',
        }),
        null,
      );
    });

    it('MFA key ignores idp and role — only host and username matter', () => {
      const keyWithoutOauthFields = buildCacheKey({
        tokenType: CacheTokenType.MFA_TOKEN,
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
      });
      const keyWithIgnoredOauthFields = buildCacheKey({
        tokenType: CacheTokenType.MFA_TOKEN,
        oauthIdpUrl: 'some-idp-that-is-ignored.snowflakecomputing.com',
        snowflakeHost: 'account.snowflakecomputing.com',
        username: 'user',
        role: 'ignored_role',
      });
      assert.strictEqual(keyWithoutOauthFields, keyWithIgnoredOauthFields);
    });

    it('normalizes URLs and unquoted identifiers to lowercase', () => {
      const keyLower = buildCacheKey({
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
        oauthIdpUrl: 'https://login.snowflakecomputing.com/oauth2/',
        snowflakeHost: 'https://account.snowflakecomputing.com/',
        username: 'john.doe@snowflake.com',
        role: 'analyst_role',
      });
      const keyUpper = buildCacheKey({
        tokenType: CacheTokenType.OAUTH_ACCESS_TOKEN,
        oauthIdpUrl: 'HTTPS://LOGIN.SNOWFLAKECOMPUTING.COM/OAUTH2',
        snowflakeHost: 'ACCOUNT.SNOWFLAKECOMPUTING.COM',
        username: 'JOHN.DOE@SNOWFLAKE.COM',
        role: 'ANALYST_ROLE',
      });
      assert.strictEqual(keyLower, keyUpper);
    });
  });

  describe('ConnectionConfig integration with buildCacheKey', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ConnectionConfig = require('../../../lib/connection/connection_config');

    it('preserves explicit port from ConnectionConfig.accessUrl when port option is set', () => {
      const cfgDefault = new ConnectionConfig(
        { account: 'myacct', username: 'user', password: 'pwd' },
        false,
      );
      const cfgPort8443 = new ConnectionConfig(
        { account: 'myacct', port: 8443, username: 'user', password: 'pwd' },
        false,
      );
      const cfgExplicit443 = new ConnectionConfig(
        {
          accessUrl: 'https://myacct.snowflakecomputing.com:443',
          account: 'myacct',
          username: 'user',
          password: 'pwd',
        },
        false,
      );

      const keyDefault = buildCacheKey({
        tokenType: CacheTokenType.MFA_TOKEN,
        snowflakeHost: cfgDefault.accessUrl,
        username: cfgDefault.username,
      });
      const keyPort8443 = buildCacheKey({
        tokenType: CacheTokenType.MFA_TOKEN,
        snowflakeHost: cfgPort8443.accessUrl,
        username: cfgPort8443.username,
      });
      const keyExplicit443 = buildCacheKey({
        tokenType: CacheTokenType.MFA_TOKEN,
        snowflakeHost: cfgExplicit443.accessUrl,
        username: cfgExplicit443.username,
      });

      assert.notStrictEqual(keyDefault, keyPort8443);
      assert.notStrictEqual(keyDefault, keyExplicit443);
      assert.notStrictEqual(keyPort8443, keyExplicit443);
    });
  });
});
