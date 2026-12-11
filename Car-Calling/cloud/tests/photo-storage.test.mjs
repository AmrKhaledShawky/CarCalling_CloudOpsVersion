import assert from 'node:assert/strict';
import test from 'node:test';
import { createCarImageStorage } from '../../backend/src/services/car/carImageStorage.js';

const png = {
  buffer: Buffer.from('89504e470d0a1a0a0000000000000000', 'hex'),
  mimetype: 'image/png'
};

const makeStorage = () => {
  const requests = [];
  const client = { send: async (command) => {
    requests.push(command);
    return { Body: png.buffer, ContentType: png.mimetype };
  } };
  return { storage: createCarImageStorage({ bucket: 'test-photos', client }), requests };
};

test('S3 upload persists a scoped key and a stable listing URL, then retrieves the same key', async () => {
  const { storage, requests } = makeStorage();
  const saved = await storage.save(png, 'Listing', async (image) => image);

  assert.match(saved.publicId, /^listing-photos\/[a-f0-9-]{36}\.png$/);
  const filename = saved.publicId.split('/')[1];
  assert.equal(saved.url, `/api/public/car-images/${filename}`);
  assert.deepEqual(requests[0].input, {
    Bucket: 'test-photos', Key: saved.publicId, Body: png.buffer,
    ContentType: 'image/png', ServerSideEncryption: 'AES256'
  });
  assert.deepEqual((await storage.read(filename)).Body, png.buffer);
  assert.deepEqual(requests[1].input, { Bucket: 'test-photos', Key: saved.publicId });
});

test('S3 mode rejects an unsupported file or a key outside the listing prefix', async () => {
  const { storage, requests } = makeStorage();
  await assert.rejects(storage.save({ ...png, buffer: Buffer.from('invalid') }, '', () => {}), { statusCode: 400 });
  await assert.rejects(storage.save({ ...png, mimetype: 'image/svg+xml' }, '', () => {}), { statusCode: 400 });
  await assert.rejects(storage.read('../protected.txt'), { statusCode: 404 });
  assert.equal(requests.length, 0);
});

test('a known database rejection deletes the new object and preserves the original error', async () => {
  const { storage, requests } = makeStorage();
  const failure = Object.assign(new Error('duplicate VIN'), { code: 11000 });
  await assert.rejects(storage.save(png, '', () => { throw failure; }), (error) => error === failure);
  assert.equal(requests[1].constructor.name, 'DeleteObjectCommand');
  assert.deepEqual(requests[1].input, { Bucket: 'test-photos', Key: requests[0].input.Key });
});

test('an uncertain database failure retains the uploaded image for reconciliation', async () => {
  const { storage, requests } = makeStorage();
  await assert.rejects(storage.save(png, '', () => { throw new Error('connection lost'); }), /connection lost/);
  assert.equal(requests.length, 1);
});

test('local development preserves embedded images and fileless updates', async () => {
  const storage = createCarImageStorage({});
  assert.equal(await storage.save(null, '', (image) => image), undefined);
  const saved = await storage.save(png, 'Listing', (image) => image);
  assert.equal(saved.url, `data:image/png;base64,${png.buffer.toString('base64')}`);
  await assert.rejects(storage.read('0b5bbb18-03f0-4092-85fa-a85b9be91edb.png'), { statusCode: 404 });
});
