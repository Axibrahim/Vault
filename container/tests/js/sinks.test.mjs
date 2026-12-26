import "fake-indexeddb/auto";          // Node has no IndexedDB, where the received blocks are kept
import test from "node:test";
import assert from "node:assert/strict";
import { FolderSink, PhoneSink } from "../../static/js/transfer/sinks.js";
import { BLOCK_SIZE } from "../../static/js/transfer/protocol.js";
import { scanFile } from "../../static/js/transfer/blocks.js";
import { randomBytes } from "./harness.mjs";

// A folder in memory with the same calls the browser's folder handle has.
function fakeDir({ corrupt = false, writable = true } = {}) {
  const files = new Map();
  return {
    files,
    async queryPermission() { return writable ? "granted" : "prompt"; },
    async getFileHandle(name, { create } = {}) {
      if (!files.has(name)) {
        if (!create) throw Object.assign(new Error("none"), { name: "NotFoundError" });
        files.set(name, new Blob([]));
      }
      return {
        async createWritable() {
          const parts = [];
          return {
            async write(part) { parts.push(part); },
            async close() { files.set(name, new Blob(corrupt ? ["x", ...parts] : parts)); },
            async abort() {},
          };
        },
        async getFile() { return files.get(name); },
      };
    },
    async removeEntry(name) { files.delete(name); },
  };
}

const metaOf = async (bytes, name = "a.bin") => ({
  name, size: bytes.length, type: "application/octet-stream", peerId: "p1", digest: (await scanFile(new Blob([bytes]))).digest,
});

async function receive(sink, bytes, name) {
  const writer = await sink.open(await metaOf(bytes, name));
  const { hashes } = await scanFile(new Blob([bytes]));
  for (let i = 0; i < hashes.length; i += 1) {
    await writer.writeBlock(i, bytes.subarray(i * BLOCK_SIZE, (i + 1) * BLOCK_SIZE), hashes[i]);
  }
  return { writer, hashes };
}

const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());

test("the computer saves a verified file into the chosen folder", async () => {
  const dir = fakeDir();
  const sink = new FolderSink(dir);
  assert.equal(await sink.ready(), true);
  const bytes = randomBytes(BLOCK_SIZE + 100);
  const { writer, hashes } = await receive(sink, bytes);
  assert.deepEqual(await writer.finish(hashes), { name: "a.bin" });
  assert.deepEqual(await bytesOf(dir.files.get("a.bin")), bytes);
});

test("a file damaged on its way to disk is deleted, not kept", async () => {
  const dir = fakeDir({ corrupt: true });
  const sink = new FolderSink(dir);
  const { writer, hashes } = await receive(sink, randomBytes(5000));
  await assert.rejects(writer.finish(hashes), (e) => e.integrity === true);
  assert.equal(dir.files.size, 0);
  assert.equal(sink.reserved.size, 0);
});

test("an existing file is never overwritten", async () => {
  const dir = fakeDir();
  dir.files.set("a.bin", new Blob(["old"]));
  const { writer, hashes } = await receive(new FolderSink(dir), randomBytes(20));
  assert.deepEqual(await writer.finish(hashes), { name: "a (1).bin" });
});

test("the folder must still be writable", async () => {
  assert.equal(await new FolderSink(fakeDir({ writable: false })).ready(), false);
});

test("saved blocks are found again, and aborting removes them", async () => {
  const bytes = randomBytes(300);
  const sink = new PhoneSink();
  const { writer } = await receive(sink, bytes);
  const list = [{ id: "f1", ...(await metaOf(bytes)) }];
  assert.equal((await sink.held("p1", list)).get("f1").length, 1);
  await writer.abort();
  assert.equal((await sink.held("p1", list)).size, 0);
});

test("the phone returns the verified file", async () => {
  const sink = new PhoneSink();
  assert.equal(await sink.ready(), true);
  const bytes = randomBytes(BLOCK_SIZE + 7);
  const { writer, hashes } = await receive(sink, bytes, "photo.bin");
  const result = await writer.finish(hashes);
  assert.equal(result.name, "photo.bin");
  assert.deepEqual(await bytesOf(result.file), bytes);
  await result.discard();
});

test("the phone refuses a file that does not match and frees its name", async () => {
  const sink = new PhoneSink();
  const { writer, hashes } = await receive(sink, randomBytes(300));
  hashes[0] = "f".repeat(64);
  await assert.rejects(writer.finish(hashes), (e) => e.integrity === true);
  assert.equal(sink.used.size, 0);
});

test("clearing leftovers at start-up never fails", async () => {
  await PhoneSink.purge();
});