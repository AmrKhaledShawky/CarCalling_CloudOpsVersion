import express from 'express';
import { pipeline } from 'node:stream/promises';
import { param } from 'express-validator';
import {
  getAvailableCars,
  getCar,
  getCars,
  searchCars
} from '../controllers/carController.js';
import validateRequest from '../middleware/validateRequest.js';
import Car from '../models/Car.js';
import imageStorage, { filenamePattern } from '../services/car/carImageStorage.js';
import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = express.Router();

const carIdValidation = [
  param('id')
    .isMongoId()
    .withMessage('Please provide a valid car ID')
];

const validatePublicRequest = validateRequest();

router.get('/car-images/:filename', asyncHandler(async (req, res) => {
  const { filename } = req.params;
  if (!filenamePattern.test(filename) || !await Car.exists({ 'images.publicId': `listing-photos/${filename}` })) {
    throw new ApiError(404, 'Listing image not found');
  }

  const image = await imageStorage.read(filename);
  const contentType = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
  res.type(contentType[filename.split('.').pop()]);
  res.set('Cache-Control', 'public, max-age=60');
  if (image.ContentLength !== undefined) res.set('Content-Length', String(image.ContentLength));
  await pipeline(image.Body, res);
}));

router.get('/cars', getCars);
router.get('/cars/available', getAvailableCars);
router.get('/cars/search', searchCars);
router.get('/cars/:id', carIdValidation, validatePublicRequest, getCar);

export default router;
