const cloudinary = require('cloudinary').v2;
const multer = require('multer');
require('dotenv').config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const ALLOWED_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
]);

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per file
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    if (ALLOWED_MIMES.has(file.mimetype)) return cb(null, true);
    cb(new Error('Unsupported image format'));
  },
});

function sendToCloudinary(req, next) {
  if (!req.file) return next();
  const stream = cloudinary.uploader.upload_stream(
    {
      folder: 'ccsd_uploads',
      resource_type: 'image',
      allowed_formats: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif'],
    },
    (err, result) => {
      if (err) return next(err);
      req.file.path = result.secure_url;
      req.file.filename = result.public_id;
      next();
    }
  );
  stream.end(req.file.buffer);
}

module.exports = {
  single: (field) => (req, res, next) => {
    multerUpload.single(field)(req, res, (err) => {
      if (err) return next(err);
      sendToCloudinary(req, next);
    });
  },
};
