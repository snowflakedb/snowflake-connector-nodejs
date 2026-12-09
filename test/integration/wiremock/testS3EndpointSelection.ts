/*
 * Verifies that S3 PUT and GET connect only to the host that follows from the stageInfo Snowflake
 * sends, whatever AWS FIPS, dualstack or endpoint URL settings the client host has.
 *
 * WireMock plays both Snowflake (query-request returns the stage info) and S3. The real S3 host
 * names do not resolve to WireMock, so the AWS SDK HTTP handler is wrapped: it records the host
 * the SDK picked and then sends the request to WireMock.
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sinon from 'sinon';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import { HttpRequest } from '@smithy/protocol-http';
import type { Connection } from 'snowflake-sdk';
import { WireMockRestClient } from 'wiremock-rest-client';
import { runWireMockAsync, addWireMockMappingsFromFile } from '../../wiremockRunner';
import * as testUtil from '../testUtil';
import * as Util from '../../../lib/util';

const BUCKET = 'sfc-endpoint-test-bucket';
const STAGE_PATH = 'stage/';
const FILE_NAME = 'data.csv';
const FILE_CONTENT = 'a,b\n1,2\n';
const OVERRIDE_ENDPOINT_URL = 'https://s3-override.snowflake.com';

interface AwsSetting {
  env?: Record<string, string>;
  profile?: string;
}

interface ServerStage {
  name: string;
  region: string;
  endPoint: string | null;
  expectedHost: string;
}

const TEST_AWS_SETTINGS: Record<string, AwsSetting> = {
  'no AWS settings': {},
  AWS_USE_FIPS_ENDPOINT: { env: { AWS_USE_FIPS_ENDPOINT: 'true' } },
  AWS_USE_DUALSTACK_ENDPOINT: { env: { AWS_USE_DUALSTACK_ENDPOINT: 'true' } },
  AWS_ENDPOINT_URL: { env: { AWS_ENDPOINT_URL: OVERRIDE_ENDPOINT_URL } },
  AWS_ENDPOINT_URL_S3: { env: { AWS_ENDPOINT_URL_S3: OVERRIDE_ENDPOINT_URL } },
  'profile endpoint_url': { profile: `[default]\nendpoint_url = ${OVERRIDE_ENDPOINT_URL}\n` },
  'profile services s3 endpoint_url': {
    profile:
      '[default]\nservices = s3-override\n\n' +
      `[services s3-override]\ns3 =\n  endpoint_url = ${OVERRIDE_ENDPOINT_URL}\n`,
  },
};

describe('S3 endpoint selection', () => {
  let wiremock: WireMockRestClient;
  const ports = { http: 0, https: 0 };
  let tmpDir: string;
  let putFilePath: string;
  let s3Hosts: Set<string>;

  before(async () => {
    ports.http = await Util.getFreePort();
    ports.https = await Util.getFreePort();
    wiremock = await runWireMockAsync(ports.http, {
      wiremockJarArgs: ['--https-port', String(ports.https)],
    });
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 's3-endpoint-selection-'));
    putFilePath = testUtil.createTempFile(tmpDir, FILE_NAME, FILE_CONTENT);
  });

  beforeEach(async () => {
    s3Hosts = new Set();
    const originalHandle = NodeHttpHandler.prototype.handle;
    sinon.stub(NodeHttpHandler.prototype, 'handle').callsFake(function (
      this: NodeHttpHandler,
      request: HttpRequest,
      options,
    ) {
      s3Hosts.add(request.hostname);
      request.hostname = '127.0.0.1';
      request.port = ports.https;
      return originalHandle.call(this, request, options);
    });
    await addWireMockMappingsFromFile(wiremock, 'wiremock/mappings/login_request_ok.json');
    await addWireMockMappingsFromFile(wiremock, 'wiremock/mappings/telemetry_send_ok.json');
    await mountS3Backend();
  });

  afterEach(async () => {
    sinon.restore();
    await wiremock.mappings.resetAllMappings();
    await wiremock.requests.deleteAllRequests();
  });

  after(async () => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await wiremock.global.shutdown();
  });

  function stubAwsSettings(setting: AwsSetting) {
    // The SDK caches the AWS config file by its path, so every test needs its own file.
    const configFile = path.join(fs.mkdtempSync(path.join(tmpDir, 'aws-')), 'config');
    if (setting.profile) {
      fs.writeFileSync(configFile, setting.profile);
    }
    const envWithoutAwsSettings = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !name.startsWith('AWS_')),
    );
    sinon.stub(process, 'env').value({
      ...envWithoutAwsSettings,
      ...setting.env,
      AWS_CONFIG_FILE: configFile,
      AWS_SHARED_CREDENTIALS_FILE: path.join(tmpDir, 'missing-aws-credentials'),
      // Trust WireMock's self-signed certificate on the S3 HTTPS endpoint.
      NODE_TLS_REJECT_UNAUTHORIZED: '0',
    });
  }

  async function mountS3Backend() {
    const objectPath = `/${STAGE_PATH}${FILE_NAME}`;
    const mappings = [
      { method: 'HEAD', response: { status: 200, headers: { 'x-amz-meta-sfc-digest': 'digest' } } },
      { method: 'PUT', response: { status: 200, headers: { ETag: '"etag"' } } },
      { method: 'GET', response: { status: 200, body: FILE_CONTENT } },
    ];
    for (const { method, response } of mappings) {
      await wiremock.mappings.createMapping({ request: { method, urlPath: objectPath }, response });
    }
    // The driver checks bucket acceleration before every transfer.
    await wiremock.mappings.createMapping({
      request: { method: 'GET', urlPath: '/', queryParameters: { accelerate: { matches: '.*' } } },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
        body: '<AccelerateConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"/>',
      },
    });
  }

  async function stubQueryResponse(data: Record<string, unknown>) {
    await wiremock.mappings.createMapping({
      request: { urlPathPattern: '/queries/v1/query-request.*', method: 'POST' },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: { data, code: null, message: null, success: true },
      },
    });
  }

  function stageInfo(stage: ServerStage) {
    return {
      locationType: 'S3',
      location: `${BUCKET}/${STAGE_PATH}`,
      path: STAGE_PATH,
      region: stage.region,
      endPoint: stage.endPoint,
      useS3RegionalUrl: false,
      presignedUrl: null,
      creds: {
        AWS_KEY_ID: 'TEST_AWS_KEY_ID',
        AWS_SECRET_KEY: 'TEST_AWS_SECRET_KEY',
        AWS_TOKEN: 'TEST_AWS_TOKEN',
      },
    };
  }

  async function runPut(connection: Connection, stage: ServerStage) {
    await stubQueryResponse({
      command: 'UPLOAD',
      src_locations: [putFilePath],
      parallel: 1,
      autoCompress: false,
      overwrite: true,
      sourceCompression: 'auto_detect',
      stageInfo: stageInfo(stage),
      encryptionMaterial: null,
    });
    const { rows } = await testUtil.executeCmdAsync(connection, `PUT file://${putFilePath} @~`);
    assert.strictEqual(rows[0].status, 'UPLOADED', JSON.stringify(rows[0]));
  }

  async function runGet(connection: Connection, stage: ServerStage) {
    const localDir = fs.mkdtempSync(path.join(tmpDir, 'get-'));
    await stubQueryResponse({
      command: 'DOWNLOAD',
      src_locations: [FILE_NAME],
      localLocation: localDir,
      presignedUrls: [],
      parallel: 1,
      stageInfo: stageInfo(stage),
      encryptionMaterial: null,
    });
    const { rows } = await testUtil.executeCmdAsync(
      connection,
      `GET @~/${FILE_NAME} file://${localDir}`,
    );
    assert.strictEqual(rows[0].status, 'DOWNLOADED', JSON.stringify(rows[0]));
    assert.strictEqual(fs.readFileSync(path.join(localDir, FILE_NAME), 'utf8'), FILE_CONTENT);
  }

  [
    {
      name: 'endpoint sent by the server (gov FIPS)',
      region: 'us-gov-west-1',
      endPoint: 's3-fips.us-gov-west-1.amazonaws.com',
      expectedHost: `${BUCKET}.s3-fips.us-gov-west-1.amazonaws.com`,
    },
    {
      name: 'regional host when the server sends no endpoint',
      region: 'us-west-2',
      endPoint: null,
      expectedHost: `${BUCKET}.s3.us-west-2.amazonaws.com`,
    },
  ].forEach((stage) => {
    describe(`connects to the ${stage.name}`, () => {
      [
        { name: 'PUT', run: runPut },
        { name: 'GET', run: runGet },
      ].forEach((transfer) => {
        Object.entries(TEST_AWS_SETTINGS).forEach(([settingName, setting]) => {
          it(`${transfer.name} with ${settingName}`, async () => {
            stubAwsSettings(setting);
            const connection = testUtil.createConnection({
              accessUrl: `http://127.0.0.1:${ports.http}`,
            });
            await testUtil.connectAsync(connection);
            await transfer.run(connection, stage);
            assert.deepStrictEqual([...s3Hosts], [stage.expectedHost]);
          });
        });
      });
    });
  });
});
