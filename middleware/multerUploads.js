const multer = require('multer');
const path = require('path');

// Helper to create storage for a given folder
function createStorage(folder) {
  return multer.diskStorage({
    destination: function (req, file, cb) {
      cb(null, path.join(__dirname, '../uploads/', folder));
    },
    filename: function (req, file, cb) {
      const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
      cb(null, uniqueSuffix + '-' + file.originalname.replace(/\s+/g, '_'));
    }
  });
}

const videoUpload = multer({ storage: createStorage('videos') });
const imageUpload = multer({ storage: createStorage('images') });
const thumbnailUpload = multer({ storage: createStorage('thumbnails') });

module.exports = {
  videoUpload,
  imageUpload,
  thumbnailUpload
};
