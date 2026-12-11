import { randomUUID } from 'node:crypto';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import ApiError from '../../utils/ApiError.js';
import logger from '../../utils/logger.js';

const keyPrefix = 'listing-photos/';
export const filenamePattern = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.(jpg|png|gif|webp)$/;

const formats = {
  'image/jpeg': ['jpg', (buffer) => buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))],
  'image/png': ['png', (buffer) => buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))],
  'image/gif': ['gif', (buffer) => /^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6))],
  'image/webp': ['webp', (buffer) => buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP']
};

const localImageUrl = (file) => {
  if (file.buffer && file.mimetype) {
    return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
  }
  if (file.filename) return `uploads/${file.filename}`;
  return file.path?.replace(/\\/g, '/') || '';
};

export const createCarImageStorage = ({ bucket, client = bucket ? new S3Client({}) : null }) => {
  const save = async (file, alt, persist) => {
    if (!file) return persist(undefined);
    if (!client) return persist({ url: localImageUrl(file), alt, isPrimary: true });

    const format = formats[file.mimetype];
    if (!Array.isArray(format) || !Buffer.isBuffer(file.buffer) || !format[1](file.buffer)) {
      throw new ApiError(400, 'Upload a valid JPEG, PNG, GIF or WebP image');
    }

    const filename = `${randomUUID()}.${format[0]}`;
    const key = `${keyPrefix}${filename}`;
    const object = { Bucket: bucket, Key: key };

    try {
      await client.send(new PutObjectCommand({
        ...object, Body: file.buffer, ContentType: file.mimetype, ServerSideEncryption: 'AES256'
      }));
    } catch (error) {
      logger.error({ code: error.name }, 'Listing image upload failed');
      throw new ApiError(502, 'Listing image storage is unavailable');
    }

    try {
      return await persist({ publicId: key, url: `/api/public/car-images/${filename}`, alt, isPrimary: true });
    } catch (error) {
      // These errors establish that MongoDB rejected the write. Keep the object when the outcome is uncertain.
      if (error.name === 'ValidationError' || error.code === 11000 || error.statusCode === 404) {
        try {
          await client.send(new DeleteObjectCommand(object));
        } catch (cleanupError) {
          logger.warn({ key, code: cleanupError.name }, 'Could not remove a rejected listing image');
        }
      }
      throw error;
    }
  };

  const read = async (filename) => {
    if (!client || !filenamePattern.test(filename)) throw new ApiError(404, 'Listing image not found');

    try {
      return await client.send(new GetObjectCommand({ Bucket: bucket, Key: `${keyPrefix}${filename}` }));
    } catch (error) {
      if (error.name === 'NoSuchKey' || error.$metadata?.httpStatusCode === 404) {
        throw new ApiError(404, 'Listing image not found');
      }
      logger.error({ code: error.name }, 'Listing image retrieval failed');
      throw new ApiError(502, 'Listing image storage is unavailable');
    }
  };

  return { save, read };
};

export default createCarImageStorage({ bucket: process.env.CAR_PHOTO_BUCKET });
