const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('cloudinary').v2;
const ApiResponse = require('../utils/apiResponse');

// Configure Cloudinary SDK (credentials from env)
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

// ─── Cloudinary storage presets ───────────────────────────────────────────────

const profilePhotoStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'ruralconnect/profiles',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face' }],
    public_id: (req) => `profile_${req.user._id}_${Date.now()}`,
  },
});

const productImageStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'ruralconnect/products',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto' }],
    public_id: (req) => `product_${req.user._id}_${Date.now()}`,
  },
});

const prescriptionStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'ruralconnect/prescriptions',
    allowed_formats: ['jpg', 'jpeg', 'png', 'pdf'],
    // No resize — preserve prescription readability
    public_id: (req) => `rx_${req.user._id}_${Date.now()}`,
  },
});

const driverDocStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: 'ruralconnect/driver-docs',
    allowed_formats: ['jpg', 'jpeg', 'png', 'pdf'],
    public_id: (req) => `doc_${req.user._id}_${req.params.docType || 'doc'}_${Date.now()}`,
  },
});

// ─── File size limits ─────────────────────────────────────────────────────────

const limits = {
  profilePhoto: { fileSize: 5 * 1024 * 1024 },   // 5 MB
  productImage: { fileSize: 10 * 1024 * 1024 },   // 10 MB
  prescription: { fileSize: 10 * 1024 * 1024 },   // 10 MB
  driverDoc: { fileSize: 10 * 1024 * 1024 },      // 10 MB
};

// ─── File type filter ─────────────────────────────────────────────────────────

const imageFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'Only image files are allowed'), false);
  }
};

const imageOrPdfFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/') || file.mimetype === 'application/pdf') {
    cb(null, true);
  } else {
    cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', 'Only images or PDFs are allowed'), false);
  }
};

// ─── Multer instances ─────────────────────────────────────────────────────────

const uploadProfilePhoto = multer({
  storage: profilePhotoStorage,
  limits: limits.profilePhoto,
  fileFilter: imageFilter,
});

const uploadProductImage = multer({
  storage: productImageStorage,
  limits: limits.productImage,
  fileFilter: imageFilter,
});

const uploadPrescription = multer({
  storage: prescriptionStorage,
  limits: limits.prescription,
  fileFilter: imageOrPdfFilter,
});

const uploadDriverDoc = multer({
  storage: driverDocStorage,
  limits: limits.driverDoc,
  fileFilter: imageOrPdfFilter,
});

// ─── Multer error handler ─────────────────────────────────────────────────────

const handleUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return ApiResponse.badRequest(res, 'File too large');
    }
    return ApiResponse.badRequest(res, `Upload error: ${err.message}`);
  }
  next(err);
};

module.exports = {
  uploadProfilePhoto,
  uploadProductImage,
  uploadPrescription,
  uploadDriverDoc,
  handleUploadError,
  cloudinary,
};
