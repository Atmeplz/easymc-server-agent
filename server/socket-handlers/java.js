/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Java domain socket handlers: detection, download and custom path.
 */
module.exports = function registerJavaHandlers(socket, { javaManager }) {
  socket.on('java:check', async () => {
    const status = await javaManager.detectJava();
    socket.emit('java:status', status);
  });

  socket.on('java:download', async ({ javaVersion }) => {
    try {
      const result = await javaManager.downloadJre(javaVersion, (progress) => {
        socket.emit('java:download_progress', progress);
      });
      socket.emit('java:ready', result);
    } catch (err) {
      socket.emit('java:error', { error: err.message });
    }
  });

  socket.on('java:set_path', async ({ javaPath }) => {
    const check = await javaManager.checkJavaAt(javaPath);
    if (check) {
      socket.emit('java:ready', { path: javaPath, ...check });
    } else {
      socket.emit('java:error', { error: 'The selected Java path is invalid.' });
    }
  });
};
