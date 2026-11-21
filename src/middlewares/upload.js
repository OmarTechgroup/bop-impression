const multer = require('multer');
const { MAX_JUSTIFICATIF } = require('../services/depense.service');

/**
 * Un seul fichier « justificatif » gardé en mémoire (5 Mo max) : il n'est écrit sur disque
 * qu'après validation du formulaire et de sa signature. Ne traite que les requêtes multipart.
 */
const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_JUSTIFICATIF, files: 1, fields: 40, fieldSize: 64 * 1024 },
}).single('justificatif');

function uploadJustificatif(req, res, next) {
  parser(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      // Le formulaire est réaffiché avec le message ; le contrôle CSRF s'applique toujours ensuite.
      req.uploadError =
        err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (5 Mo maximum)' : 'Fichier refusé : un seul justificatif';
      req.body = req.body || {};
      return next();
    }
    return next(err);
  });
}

module.exports = { uploadJustificatif };
