import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { S3Storage } from "../src/modules/storage/lib/s3";
import { NotFoundError, StorageAlreadyExistsError } from "../src/modules/storage";

const files = new Map<string, { body: Buffer; mime: string; checksum?: string }>();

async function objectRequest(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url ?? "/", "http://localhost");
  const key = url.pathname;
  const file = files.get(key);
  const tag = (body: Buffer) => `"${createHash("md5").update(body).digest("hex")}"`;
  if (request.method === "PUT") {
    const source = request.headers["x-amz-copy-source"];
    if (typeof source === "string") {
      const from = files.get(`/${decodeURIComponent(source)}`);
      if (!from || request.headers["x-amz-copy-source-if-match"] !== tag(from.body)) {
        response.writeHead(412).end("<Error><Code>PreconditionFailed</Code></Error>");
        return;
      }
      files.set(key, { ...from, mime: String(request.headers["content-type"]) });
      response.writeHead(200).end("<CopyObjectResult><ETag>copied</ETag></CopyObjectResult>");
      return;
    }
    if (file && request.headers["if-none-match"] === "*") {
      response.writeHead(412).end("<Error><Code>PreconditionFailed</Code></Error>");
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    files.set(key, { body: Buffer.concat(chunks), mime: String(request.headers["content-type"]),
      checksum: typeof request.headers["x-amz-checksum-sha256"] === "string" ? request.headers["x-amz-checksum-sha256"] : undefined });
    response.writeHead(200).end();
  } else if (request.method === "DELETE") {
    files.delete(key);
    response.writeHead(204).end();
  } else if (!file) {
    response.writeHead(404).end("<Error><Code>NoSuchKey</Code></Error>");
  } else {
    response.setHeader("ETag", tag(file.body));
    if (request.headers.range === "bytes=0-15") {
      assert.equal(request.headers["if-match"], tag(file.body));
      const prefix = file.body.subarray(0, 16);
      response.writeHead(206, {
        "Content-Range": `bytes 0-${prefix.length - 1}/${file.body.length}`,
        "Content-Length": prefix.length,
      }).end(prefix);
      return;
    }
    response.setHeader("Content-Length", file.body.length);
    response.setHeader("Content-Type", file.mime);
    const disposition = url.searchParams.get("response-content-disposition");
    if (disposition) response.setHeader("Content-Disposition", disposition);
    if (file.checksum) response.setHeader("x-amz-checksum-sha256", file.checksum);
    response.writeHead(200).end(request.method === "HEAD" ? undefined : file.body);
  }
}

const server = createServer((request, response) => {
  objectRequest(request, response).catch(() => response.writeHead(500).end());
});

async function main() {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const s3 = new S3Storage({
    endpoint: `http://127.0.0.1:${address.port}`, region: "us-east-1", bucket: "test",
    accessKeyId: "test-key", secretAccessKey: "test-secret",
  });
  const key = "courses/sample/lesson.zip";
  const body = Buffer.from("storage verification");
  const checksum = createHash("sha256").update(body).digest("hex");
  const input = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(body); controller.close(); },
  });
  const meta = { mimeType: "application/zip", sizeBytes: BigInt(body.length), checksum };
  await s3.put(key, input, meta);
  assert.deepEqual(await s3.metadata(key), meta);
  assert.deepEqual(Buffer.from(await new Response((await s3.get(key)).stream).arrayBuffer()), body);
  await assert.rejects(s3.put(key, body, meta), StorageAlreadyExistsError);
  await s3.delete(key);
  assert.equal(await s3.metadata(key), null);
  await assert.rejects(s3.get(key), NotFoundError);
  console.log("S3 driver stream, checksum metadata, conditional overwrite, deletion and 404 checks passed.");

  const archive = Buffer.alloc(5 * 1024 * 1024);
  archive.set([0x50, 0x4b, 0x03, 0x04]);
  const stage = "tmp/fixture.zip";
  const upload = new URL(await s3.createZipUploadUrl(stage, archive.length));
  assert.equal(upload.searchParams.get("X-Amz-Expires"), "900");
  assert.match(upload.searchParams.get("X-Amz-SignedHeaders") ?? "", /content-length/);
  assert.match(upload.searchParams.get("X-Amz-SignedHeaders") ?? "", /if-none-match/);
  const send = (body: Buffer, url: URL, mime = "application/zip") => fetch(url, {
    method: "PUT", body: new Uint8Array(body),
    headers: { "Content-Type": mime, "If-None-Match": "*" },
  });
  assert.equal((await send(archive, upload)).status, 200);
  assert.equal((await send(archive, upload)).status, 412);
  await assert.rejects(s3.promoteZip(stage, key, archive.length - 1), /size/);
  assert.equal((await s3.promoteZip(stage, key, archive.length)).sizeBytes, BigInt(archive.length));
  const invalid = Buffer.from("MZ not a ZIP file");
  const bad = "tmp/renamed.zip";
  assert.equal((await send(invalid, new URL(await s3.createZipUploadUrl(bad, invalid.length)))).status, 200);
  await assert.rejects(s3.promoteZip(bad, "courses/sample/invalid.zip", invalid.length), /not a ZIP/);
  const attachment = 'attachment; filename="lesson.zip"';
  const signed = new URL(await s3.createDownloadUrl(key, attachment));
  assert.equal(signed.searchParams.get("X-Amz-Expires"), "120");
  const download = await fetch(signed);
  assert.equal(download.headers.get("content-disposition"), attachment);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), archive);
  console.log("S3 direct 5 MiB upload, ZIP validation, conditional staging and signed download checks passed.");

  const video = Buffer.alloc(5 * 1024 * 1024);
  video.set([0x1a, 0x45, 0xdf, 0xa3]);
  const videoStage = "tmp/editorial-video";
  const videoKey = "videos/editorial.webm";
  const videoUpload = new URL(await s3.createVideoUploadUrl(videoStage, video.length, "video/webm"));
  assert.equal((await send(video, videoUpload, "video/webm")).status, 200);
  await assert.rejects(s3.promoteVideo(videoStage, videoKey, video.length - 1, "video/webm"), /size/);
  await assert.rejects(s3.promoteVideo(videoStage, videoKey, video.length, "video/mp4"), /supported video/);
  assert.equal((await s3.promoteVideo(videoStage, videoKey, video.length, "video/webm")).mimeType, "video/webm");
  const playback = new URL(await s3.createVideoPlaybackUrl(videoKey, "video/webm"));
  assert.equal(playback.searchParams.get("response-content-type"), "video/webm");
  assert.equal(playback.searchParams.get("response-content-disposition"), "inline");
  assert.deepEqual(Buffer.from(await (await fetch(playback)).arrayBuffer()), video);
  console.log("S3 direct editorial video, size and format checks, and signed playback passed.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => { server.close(); });
