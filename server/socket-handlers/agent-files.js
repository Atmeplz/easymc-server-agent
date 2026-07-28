/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Agent file-upload socket handler.
 * NB: MAX_UPLOAD_BYTES was accidentally left commented out in the old
 * index.js, which made every upload fail with a ReferenceError — the
 * constant is defined for real here.
 */
const fs = require('fs');
const path = require('path');

// Maximum allowed upload size (10 MB) to prevent disk exhaustion.
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

module.exports = function registerAgentFileHandlers(socket, { fileGuard }) {
  socket.on('agent:upload_file', async ({ fileName, fileData }) => {
    try {
      if (!fileName || typeof fileName !== 'string') {
        socket.emit('agent:file_uploaded', { fileName, success: false, error: 'Invalid fileName.' });
        return;
      }
      const check = fileGuard.validate(fileName, 'write');
      if (!check.allowed) {
        socket.emit('agent:file_uploaded', { fileName, success: false, error: check.reason });
        return;
      }
      const buf = Buffer.from(fileData || '', 'base64');
      if (buf.length > MAX_UPLOAD_BYTES) {
        socket.emit('agent:file_uploaded', { fileName, success: false, error: 'File too large (max 10MB).' });
        return;
      }
      fs.mkdirSync(path.dirname(check.resolvedPath), { recursive: true });
      fs.writeFileSync(check.resolvedPath, buf);
      socket.emit('agent:file_uploaded', { fileName, success: true });
    } catch (err) {
      socket.emit('agent:file_uploaded', { fileName, success: false, error: err.message });
    }
  });
};
