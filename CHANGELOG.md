# Changelog

## Upcoming Release

- TBA

## 3.5.0

Changes:

- Changed the token cache key format to match other Snowflake drivers. Tokens cached by versions 3.2.0 to 3.4.1 (ID token, MFA token, OAuth access and refresh tokens) are not reused, so users have to authenticate once more after upgrading

Bugfixes:

- Fixed `PUT` and `GET` on S3 stages unintentionally using the S3 endpoint from AWS SDK settings (`AWS_USE_FIPS_ENDPOINT`, `AWS_USE_DUALSTACK_ENDPOINT`, `AWS_ENDPOINT_URL`, `AWS_ENDPOINT_URL_S3` and their AWS config file forms) instead of the one Snowflake points to
- Fixed statement and connection callbacks receiving `null` instead of `undefined` as `err` on success, which contradicted the `SnowflakeError | undefined` TypeScript typing
- Fixed connections to the same Snowflake host on different ports (for example set by the `port` option or in `accessUrl`) sharing cached tokens

## 3.4.1

Changes:

- `PUT` and `GET` errors from S3, Azure, and GCS stages now include the HTTP status of the failed storage request, e.g. `(HTTP 502)`. This helps when the storage response could not be read, such as an S3 `Deserialization error` caused by a proxy returning a plain-text error

Bugfixes:

- Fixed concurrent S3 file transfers through a proxy failing with `socket hang up`: finishing one transfer closed the proxy connections still in use by the others
- Fixed `GET` from S3 and Azure stages failing with `TypeError: Cannot read properties of null (reading 'encryptionMetadata')` when the file metadata request failed (e.g. a TLS handshake rejected by an HTTPS proxy) but the download itself succeeded. The `GET` now fails with the underlying error before decrypting the file
- Fixed a failed `GET` of an encrypted file leaving the still-encrypted download in the local directory when the file metadata request failed or the file could not be decrypted. When the metadata request fails, the error now includes its HTTP status
- Fixed `PUT` failing with `Unknown error during PUT of file` after the file was uploaded, when the follow-up request checking that the file is on the stage failed
- Fixed `GET` from GCS stages hanging forever when the connection broke while downloading the file; the download is now retried
- Fixed queries failing with `Unable to perform operation using terminated connection.` (`407002`) when the expired session could not be renewed. They now fail with the server error explaining why, e.g. `390114` when the master token expired after the connection was idle for too long
- Fixed a late session-expired response, arriving after a failed session renewal had already closed the connection, starting another renewal on the closed connection

## 3.4.0

New features:

- Added the `workloadIdentityHost` connection option that overrides the STS host used by the AWS Workload Identity flows, so AWS partitions unknown to the driver can be reached. The value is used as given; when not set, the STS host is derived from the AWS region (snowflakedb/snowflake-connector-nodejs#1479)

Changes:

- Turned OCSP off by default and marked it as `@deprecated`. OCSP support will be removed in the next major release; use CRL validation (`certRevocationCheckMode`) as an alternative (snowflakedb/snowflake-connector-nodejs#1482, snowflakedb/snowflake-connector-nodejs#1485, snowflakedb/snowflake-connector-nodejs#1489)
  - To keep using OCSP, call `snowflake.configure({ disableOCSPChecks: false })` or `snowflake.configure({ ocspFailOpen: true|false })`. `disableOCSPChecks: true` always turns OCSP off, even when `ocspFailOpen` is set. CRL still takes precedence when `certRevocationCheckMode` is enabled
  - Deprecated APIs: OCSP options (`disableOCSPChecks`, `ocspFailOpen`, `useConnectionConfigProxyForOCSP`), `connection.setupOcspPrivateLink()`, `ocspModes`, and OCSP error codes

Bugfixes:

- Fixed failed PUT operations reporting `Unknown Error in uploading a file` instead of the underlying storage error (snowflakedb/snowflake-connector-nodejs#1478)
- Hardened external-browser authentication: the local callback listener now binds to `127.0.0.1`, rejects requests whose `Origin` header does not match the connected Snowflake account, and ignores incomplete or unrelated requests instead of ending the login (snowflakedb/snowflake-connector-nodejs#1493)

Dependencies:

- Bumped `toml` dependency to `^5.0.0` (snowflakedb/snowflake-connector-nodejs#1477)

## 3.3.0

Changes:

- Cloud storage response logs now list header names instead of full header objects, keeping header values out of the logs (snowflakedb/snowflake-connector-nodejs#1471)
- Restricted the `WORKLOAD_IDENTITY` authenticator to recognized Snowflake hosts (`*.snowflakecomputing.com`/`.cn`/`.mil`). Use `SNOWFLAKE_WIF_ALLOWED_HOST_SUFFIXES` to extend the list (snowflakedb/snowflake-connector-nodejs#1472)

Bugfixes:

- Hardened OCSP response validation and PrivateLink host detection (snowflakedb/snowflake-connector-nodejs#1473)

## 3.2.0

Changes:

- Marked `RowStatement.fetchRows()` as deprecated. This method will be removed in the next major version; use `streamRows()` instead (snowflakedb/snowflake-connector-nodejs#1463)
- Removed the `getRowValue()` and `getRowValueAsString()` methods from the `Column` interface. These methods required an internal row representation that is never exposed publicly, so calling them on user-visible rows always threw a runtime error (snowflakedb/snowflake-connector-nodejs#1463)

Bugfixes:

- Fixed the TypeScript typing for `connection.fetchResult()`, which incorrectly required `sqlText` and omitted `queryId` (snowflakedb/snowflake-connector-nodejs#1462)
- Fixed Azure PUT/GET file transfers failing on non-commercial Azure clouds (snowflakedb/snowflake-connector-nodejs#1459)
- Fixed `compressFileWithGZIP` crashing the Node process with an unhandled stream `'error'` event when the source file for a `PUT` cannot be read (snowflakedb/snowflake-connector-nodejs#1454)
- Fixed token cache key collisions in multi-account and multi-role scenarios (snowflakedb/snowflake-connector-nodejs#1456)

Internal:

- Improved CRL signature verification performance by 100x (snowflakedb/snowflake-connector-nodejs#1469)

## 3.1.0

New features:

- Added `workloadIdentityAwsUseOutboundToken` connection option (default `false`) that switches AWS Workload Identity attestation to STS `GetWebIdentityToken` JWTs. This method is recommended and may become the default in a future release (snowflakedb/snowflake-connector-nodejs#1437)
- Added a `customLogger` option to `snowflake.configure()` to route the driver's log messages through your own logger (e.g. winston, pino, OpenTelemetry) instead of the built-in file/console logging (snowflakedb/snowflake-connector-nodejs#1438)

Bugfixes:

- Fixed PrivateLink OCSP proxy requests failing with `HTTP 405 Method Not Allowed` for certificates whose AIA OCSP URI contains a path component (e.g. `oneocsp.microsoft.com/ocsp`). The driver now sends `GET` requests to the `/retry/` proxy with the full AIA path preserved and the base64 OCSP request URL-encoded (snowflakedb/snowflake-connector-nodejs#1449)
- Reverted the unintentional breaking change from the 3.0.0 release (snowflakedb/snowflake-connector-nodejs#1415) that switched AWS Workload Identity attestation from SigV4 `GetCallerIdentity` to STS `GetWebIdentityToken`. AWS Workload Identity again defaults to `GetCallerIdentity`; the new method is now opt-in via `workloadIdentityAwsUseOutboundToken` (snowflakedb/snowflake-connector-nodejs#1437)
- Removed usage of deprecated `util.isString` to fix Node 24 compatibility. Added additional logging where this caused silent failure (snowflakedb/snowflake-connector-nodejs#1436)
- Fixed CRL validation failing with `crl.tbsCertList.revokedCertificates is not iterable` for CRLs that contain no revoked certificates, where the OPTIONAL `revokedCertificates` field (RFC 5280 §5.1) is absent (snowflakedb/snowflake-connector-nodejs#1448)
- Fixed an unnecessary second PUT (stage re-resolution) per file during GCS uploads when the server scopes upload credentials with an access token (snowflakedb/snowflake-connector-nodejs#1440)
- Fixed key-pair authentication ignoring `privateKeyPass` for an inline `privateKey`, so encrypted private keys can now be passed directly just like in `privateKeyPath` (snowflakedb/snowflake-connector-nodejs#1450)
- Fixed a race condition that could crash the Node process with `Error: aborted` when checking whether a file exists on an S3 stage (snowflakedb/snowflake-connector-nodejs#1453)

Internal:

- Replaced the global HTTP(S) agent cache with a per-connection cache and implemented cache cleanup when a connection is destroyed (snowflakedb/snowflake-connector-nodejs#1443)

## 3.0.0

**Breaking changes:**

- Dropped official support for Node.js 18. The minimum supported Node.js version is now 20.x, and `engines.node` is set to `>=20`. This release may still run on Node.js 18 for now, but we no longer test against it and will not investigate or fix Node 18-only issues. Treat Node 18 as unsupported and migrate to a current Node.js LTS. See the v3.0 announcement (snowflakedb/snowflake-connector-nodejs#1398) for details and migration guidance.

New features:

- Added `browserResponseRenderer` connection option to customize the HTML response shown in the browser after `EXTERNALBROWSER` and `OAUTH_AUTHORIZATION_CODE` callbacks (snowflakedb/snowflake-connector-nodejs#1416)
- Added `tokenFilePath` connection option that reads the authentication token from a file when no `token` is provided (snowflakedb/snowflake-connector-nodejs#1421)
- Added `serverSessionKeepAlive` connection option that keeps the session alive on the server side when `connection.destroy()` is called. Useful when you want to close the local connection while keeping async queries running on the server (snowflakedb/snowflake-connector-nodejs#1426)
- Added experimental multipart/chunked stage upload for large files on AWS, Azure and GCS, enabled via the `enableExperimentalMultipartUploads` configuration flag (snowflakedb/snowflake-connector-nodejs#1427)

Bugfixes:

- Fixed global URL detection incorrectly truncating account names containing "global" (e.g. `myorg-global`) (snowflakedb/snowflake-connector-nodejs#1423)
- Fixed `noProxy` connection option and `NO_PROXY` environment variable not bypassing the proxy for PrivateLink connections (snowflakedb/snowflake-connector-nodejs#1422).
- Fixed interrupted streaming HTTP responses being treated as successful empty responses instead of errors, which could cause `streamRows()` to hang silently on large result sets (snowflakedb/snowflake-connector-nodejs#1420)
- Fixed `LOCAL_FS` stage download writing to the wrong path by using the destination file's base name, consistent with cloud stages (snowflakedb/snowflake-connector-nodejs#1431)
- Fixed `OAUTH_AUTHORIZATION_CODE` cold-connect lockout from a cached invalid refresh token; the bad token is now evicted and the full browser flow restarts (snowflakedb/snowflake-connector-nodejs#1435)

Internal:

- Switched AWS Workload Identity attestation to use STS `GetWebIdentityToken` JWTs; no longer uses SigV4 `GetCallerIdentity` envelopes. (snowflakedb/snowflake-connector-nodejs#1415)
- Reverted `SESSION_ID_AS_STRING` change from snowflakedb/snowflake-connector-nodejs#1384 (introduced in 2.4.1) due to compatibility issues with session sharing between drivers (snowflakedb/snowflake-connector-nodejs#1428)

## 2.4.3

Bugfixes:

- Fixed platform-detection probe not aborting within 200ms on Bun (snowflakedb/snowflake-connector-nodejs#1412)

Dependencies:

- Bumped `@aws-sdk/*` dependencies to `~3.1051.0` to address `fast-xml-builder` security vulnerabilities (snowflakedb/snowflake-connector-nodejs#1414)

Internal:

- Added in-band telemetry reporting, as boolean flags, which connection-identifier fields were supplied at login (`account_provided`, `account_with_region`, `account_org_provided`, `region_provided`, `host_provided`); no actual customer values (hostname, account, etc.) are sent (snowflakedb/snowflake-connector-nodejs#1411)

## 2.4.2

Bugfixes:

- Destroy S3 clients after use in `s3_util.js` (`getFileHeader`, `uploadFileStream`, `nativeDownloadFile`) to prevent keepAlive socket accumulation and memory leak on long-lived pods (snowflakedb/snowflake-connector-nodejs#1403)
- Fixed `deserializeConnection()` not deriving `accessUrl`/`host` from `account`, causing it to fail with a missing `accessUrl` error when only `account` was provided (snowflakedb/snowflake-connector-nodejs#1406)
- Fixed `OAUTH_AUTHORIZATION_CODE` browser-popup loop caused by reauthentication opening a new browser window on every failed server response (regression from snowflakedb/snowflake-connector-nodejs#1394) (snowflakedb/snowflake-connector-nodejs#1409)

## 2.4.1

Bugfixes and Performance:

- Reduced peak memory usage when streaming large result sets by reordering chunk lifecycle to free the previous chunk before parsing the next one (snowflakedb/snowflake-connector-nodejs#1382)
- Fixed file name pattern matching to not match dot-prefixed files/directories by default, aligning with standard glob behavior and the default of `dot: false`. This bug was introduced in v2.3.3. (snowflakedb/snowflake-connector-nodejs#1381)
- Fixed `OAUTH_AUTHORIZATION_CODE` cache not evicting entries on server `390303` errors (snowflakedb/snowflake-connector-nodejs#1392, snowflakedb/snowflake-connector-nodejs#1394)

Dependencies:

- Bumped axios to `1.15.1` to address deprecated `url.parse()` warning in Node.js 22+ ([axios/axios#10625](https://github.com/axios/axios/pull/10625)) and to address a set of security issues, including CVE-2025-62718 (snowflakedb/snowflake-connector-nodejs#1387, snowflakedb/snowflake-connector-nodejs#1391)
- Pinned all `@aws-sdk/*` dependencies to their latest minor (patch floats only). AWS does not guarantee that minor releases avoid breaking changes for the Node.js versions we still support (Node 18+); see (snowflakedb/snowflake-connector-nodejs#1395) (snowflakedb/snowflake-connector-nodejs#1396)
- Removed `browser-request` dependency and related dead code (snowflakedb/snowflake-connector-nodejs#1387)
- Dropped `uuid` dependency in favor of Node's built-in `crypto.randomUUID()` (snowflakedb/snowflake-connector-nodejs#1397)

Internal:

- Replaced deprecated Node.js `url.parse()` with the WHATWG `URL` constructor (snowflakedb/snowflake-connector-nodejs#1380)
- Extended login-request `PLATFORM` telemetry to detect cloud VMs, managed identities, and GitHub Actions in addition to serverless environments (snowflakedb/snowflake-connector-nodejs#1386)
- The login-request now requests `sessionId` as a string to avoid precision loss (snowflakedb/snowflake-connector-nodejs#1384)
- Minicore binaries are now signed (snowflakedb/snowflake-connector-nodejs#1401)

## 2.4.0

New features:

- Added `browserRedirectPort` connection option to customize the port of the local server that receives the `EXTERNALBROWSER` authentication callback (snowflakedb/snowflake-connector-nodejs#1004)

Changes:

- Bumped `@aws-sdk/*` dependencies to address `fast-xml-parser` vulnerability (snowflakedb/snowflake-connector-nodejs#1355)
- Improved keep-alive HTTP agents with a 30-second idle socket timeout that proactively discards stale connections before the server closes them, preventing `socket hang up` and `ECONNRESET` errors (snowflakedb/snowflake-connector-nodejs#1352)

Bugfixes:

- Fixed connection pools re-prompting browser authentication for every pooled connection when using `EXTERNALBROWSER` or `OAUTH_AUTHORIZATION_CODE` authenticators; the first connection now completes auth and caches tokens before subsequent pool connections start (snowflakedb/snowflake-connector-nodejs#1359)
- Fixed session token renewal failing due to a malformed request, which caused long-running connections to disconnect instead of refreshing their expired session token (snowflakedb/snowflake-connector-nodejs#1357)
- Fixed query context cache not being updated on failed queries, which could cause stale cache when subsequent queries land on a different GS node (snowflakedb/snowflake-connector-nodejs#1375)

Internal:

- Included `spcs_token` when driver runs inside SPCS (snowflakedb/snowflake-connector-nodejs#1372)

## 2.3.6

New features:

- `connect()` now supports every authenticator type (including external browser and Okta), matching `connectAsync()` (snowflakedb/snowflake-connector-nodejs#1342)

Changes:

- Removed `@google-cloud/storage` dependency, GCS transfers now use the JSON API directly; the `forceGCPUseDownscopedCredential` connection option has been removed as it is no longer needed (snowflakedb/snowflake-connector-nodejs#1341)
- Updated default `jsonColumnVariantParser` to fall back to eval-based parsing for non-JSON-compliant variant values (e.g. `undefined`, `NaN`, `Infinity`), restoring pre-2.3.5 behavior while keeping `JSON.parse` as the primary parser (snowflakedb/snowflake-connector-nodejs#1351)

Bugfixes:

- Fixed `OAUTH_AUTHORIZATION_CODE` authenticator not honoring `openExternalBrowserCallback` connection option (snowflakedb/snowflake-connector-nodejs#1353)
- Fixed `createConnection()` and `createPool()` types to accept no arguments, matching runtime behavior of loading configuration from `connections.toml` (snowflakedb/snowflake-connector-nodejs#1347)
- Fixed `account` field in `ConnectionOptions` type to be optional, since it can be derived from `accessUrl` or `host` (snowflakedb/snowflake-connector-nodejs#1347)
- Fixed external browser SSO authentication crashing when the SSO URL request returns a server-side error (snowflakedb/snowflake-connector-nodejs#1350)

## 2.3.5

- Added ability to skip token file permission checks using `SF_SKIP_TOKEN_FILE_PERMISSIONS_VERIFICATION` env variable (snowflakedb/snowflake-connector-nodejs#1314)
- Added Node 18+ to `engines`, which is our minimum officially supported version since the 2.x release (snowflakedb/snowflake-connector-nodejs#1268)
- Added `PLATFORM` field to login-request telemetry (snowflakedb/snowflake-connector-nodejs#1269)
- Added request retries to previously uncovered query execution paths (snowflakedb/snowflake-connector-nodejs#1280)
- Added `rowStreamHighWaterMark` connection option to control how many rows are buffered when streaming query results via `statement.streamRows()` (snowflakedb/snowflake-connector-nodejs#1289)
- Added a warning when converting query result to JavaScript numbers with precision loss (snowflakedb/snowflake-connector-nodejs#1295, snowflakedb/snowflake-connector-nodejs#1296)
- Added snake_case key support when loading `connections.toml` via `createConnection()` with no arguments (snowflakedb/snowflake-connector-nodejs#1304)
- Exported `normalizeConnectionOptions()` utility to convert snake_case connection keys to camelCase, with key aliases and acronym overrides (snowflakedb/snowflake-connector-nodejs#1304)
- Added `LIBC_FAMILY` and `LIBC_VERSION` fields to login-request telemetry (snowflakedb/snowflake-connector-nodejs#1310)
- Added `crlDownloadMaxSize` config option to enforce a maximum response size limit when downloading CRL files (snowflakedb/snowflake-connector-nodejs#1321)
- Added RSASSA-PSS signature verification support to CRL validation (snowflakedb/snowflake-connector-nodejs#1325)
- Improved error details when OAuth fails (snowflakedb/snowflake-connector-nodejs#1302)
- Changed default `jsonColumnVariantParser` to `JSON.parse` (snowflakedb/snowflake-connector-nodejs#1300)
- Updated Linux GNU minicore binaries to target glibc 2.18 for broader compatibility with older Linux distributions (snowflakedb/snowflake-connector-nodejs#1332)
- Fixed OAuth crashing when using bundlers (snowflakedb/snowflake-connector-nodejs#1266)
- Fixed `Binds` typing to allow readonly arrays (snowflakedb/snowflake-connector-nodejs#1270)
- Fixed `connectAsync()` method resolving before connection is completed (snowflakedb/snowflake-connector-nodejs#1276)
- Fixed incorrect handling of callback argument that should be optional in `connect()` and `connectAsync()` (snowflakedb/snowflake-connector-nodejs#1276)
- Fixed a bug where invalid JWT was generated if user accidentally set both the `account` and the `host` in the config (snowflakedb/snowflake-connector-nodejs#1283)
- Fixed a bug where parsing the JSON media type failed when it included an optional parameter from Microsoft Identity Platform v2.0 tokens, failing OAuth Client Credentials flow (snowflakedb/snowflake-connector-nodejs#1301)
- Fixed `disableSamlUrlCheck` typing to use correct casing: `disableSamlURLCheck` (snowflakedb/snowflake-connector-nodejs#1304)
- Fixed `getDefaultCacheDir()` crashing in environments where no user home directory is configured by falling back to `os.tmpdir()` (snowflakedb/snowflake-connector-nodejs#1312)
- Fixed `SF_OCSP_RESPONSE_CACHE_DIR` not being used directly as the OCSP cache directory (snowflakedb/snowflake-connector-nodejs#1313)
- Fixed bugs in `noProxy` and `NO_PROXY` handling:
  - `.domain.com` wildcard format was not correctly matching the destination host (snowflakedb/snowflake-connector-nodejs#1309)
  - `.` was incorrectly matching as any character instead of a literal dot (snowflakedb/snowflake-connector-nodejs#1315)
  - Partial strings were incorrectly matching instead of requiring full destination match (snowflakedb/snowflake-connector-nodejs#1315)
- Fixed CRL ADVISORY mode to log failures at warn level instead of debug (snowflakedb/snowflake-connector-nodejs#1321)
- Fixed OAuth Authorization Code reauthentication not using the refreshed access token when the cached access token is expired (snowflakedb/snowflake-connector-nodejs#1318)
- Fixed OAuth Authorization Code refresh token being removed from cache when the IDP does not return a new one (snowflakedb/snowflake-connector-nodejs#1319)
- Fixed unhandled promise rejection when server returns malformed query responses (snowflakedb/snowflake-connector-nodejs#1329)
- Replaced ESLint with oxlint for better performance and out-of-the-box TypeScript support (snowflakedb/snowflake-connector-nodejs#1254)
- Bumped `fast-xml-parser` requirement to latest 5.4.1 to address CVE-2026-26278 and CVE-2026-27942 (snowflakedb/snowflake-connector-nodejs#1281 and snowflakedb/snowflake-connector-nodejs#1311)
- Removed `bn.js` dependency (snowflakedb/snowflake-connector-nodejs#1294)

## 2.3.4

- Fixed inconsistent retry behavior across HTTP requests and ensured all recoverable failures are properly retried (snowflakedb/snowflake-connector-nodejs#1230, snowflakedb/snowflake-connector-nodejs#1232, snowflakedb/snowflake-connector-nodejs#1233, snowflakedb/snowflake-connector-nodejs#1249, snowflakedb/snowflake-connector-nodejs#1250)
- Fixed invalid oauth scope when `role` and `oauthScope` are missing from the connection config (snowflakedb/snowflake-connector-nodejs#1262)
- Reduced memory usage during PUT operations (snowflakedb/snowflake-connector-nodejs#1226)
- Added Linux distribution details parsed from `/etc/os-release` to login-request telemetry (snowflakedb/snowflake-connector-nodejs#1234)
- Added `APPLICATION_PATH` to login-request telemetry (snowflakedb/snowflake-connector-nodejs#1240)
- Added additional error details to minicore telemetry (snowflakedb/snowflake-connector-nodejs#1259)
- Bumped axios to `1.13.4` to address a bug in axios interceptors (snowflakedb/snowflake-connector-nodejs#1245)
- Bumped dependencies to their latest minor versions (snowflakedb/snowflake-connector-nodejs#1247, snowflakedb/snowflake-connector-nodejs#1252, snowflakedb/snowflake-connector-nodejs#1261)
- Fixed `APPLICATION` field not being passed from connection config to login-request telemetry (snowflakedb/snowflake-connector-nodejs#1257)
- Fixed build errors in bundlers caused by the minicore module (snowflakedb/snowflake-connector-nodejs#1258)

## 2.3.3

- Replaced `glob` dependency used in `PUT` queries with a custom wildcard matching implementation (snowflakedb/snowflake-connector-nodejs#1223)
- Fixed misleading debug messages during login request (snowflakedb/snowflake-connector-nodejs#1213)
- Fixed a bug in build script resulting in minicore binaries to not be present in the dist folder (snowflakedb/snowflake-connector-nodejs#1221)

## 2.3.2

- Added official support for RHEL 9 (snowflakedb/snowflake-connector-nodejs#1196)
- Added official support for NodeJS 24 (snowflakedb/snowflake-connector-nodejs#1202)
- Fixed TypeScript definition for `getResultsFromQueryId` - `queryId` should be required and `sqlText` should be optional (snowflakedb/snowflake-connector-nodejs#1197)
- Bumped dependency `glob` to address CVE-2025-64756 (snowflakedb/snowflake-connector-nodejs#1206)
- Fixed a regression introduced in v2.3.1 where instantiating SnowflakeHttpsProxyAgent was attempted without the `new` keyword, breaking the driver when both OCSP was enabled and HTTP_PROXY environmental variable was used to set proxy (bug did not affect HTTPS_PROXY) (snowflakedb/snowflake-connector-nodejs#1192)
- Introduced shared library for extended telemetry to identify and prepare testing platform for native node addons (snowflakedb/snowflake-connector-nodejs#1212)

## 2.3.1

- Fixed a regression introduced in 2.3.0 causing PUT operations to encrypt files with wrong smkId (snowflakedb/snowflake-connector-nodejs#1184)
- Added `workloadIdentityAzureClientId` config option allowing to customize Azure Client for `WORKLOAD_IDENTITY` authentication (snowflakedb/snowflake-connector-nodejs#1174)
- Added `workloadIdentityImpersonationPath` config option for `authenticator=WORKLOAD_IDENTITY` allowing workloads to authenticate as a different identity through transitive service account impersonation (snowflakedb/snowflake-connector-nodejs#1178, snowflakedb/snowflake-connector-nodejs#1179, snowflakedb/snowflake-connector-nodejs#1182)

## 2.3.0 (Deprecated)

> **⚠️ WARNING: This version has been deprecated due to critical code issue. All changes from 2.3.0 available in 2.3.1**

- Added CRL validation. Disabled by default, see `certRevocationCheckMode` config option for details.
- Improved debug logs when dowloading query result chunks (snowflakedb/snowflake-connector-nodejs#1142)
- Fixed missing error handling in `getResultsFromQueryId()` (snowflakedb/snowflake-connector-nodejs#1173)
- Fixed invalid transformation of `null` values to `""` when using stage binds (snowflakedb/snowflake-connector-nodejs#1166)
- Extended typing of Bind (snowflakedb/snowflake-connector-nodejs#1176)

## Prior Releases

Release notes available at https://docs.snowflake.com/en/release-notes/clients-drivers/nodejs
