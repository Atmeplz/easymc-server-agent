/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Server control domain socket handlers: Minecraft server lifecycle
 * (start/stop/restart) and application shutdown.
 */
module.exports = function registerServerControlHandlers(socket, { io, server, serverManager, terminalManager, chatMonitor, schedulerManager }) {
  socket.on('server:start', async () => {
    try {
      await serverManager.start();
      io.emit('server:status', { status: 'running' });
    } catch (err) {
      socket.emit('server:error', { error: err.message });
    }
  });

  socket.on('server:stop', async () => {
    try {
      await serverManager.stop();
      io.emit('server:status', { status: 'stopped' });
    } catch (err) {
      socket.emit('server:error', { error: err.message });
    }
  });

  socket.on('server:restart', async () => {
    try {
      await serverManager.restart();
      io.emit('server:status', { status: 'running' });
    } catch (err) {
      socket.emit('server:error', { error: err.message });
    }
  });

  socket.on('app:shutdown', async () => {
    console.log('[App] Shutdown requested.');
    io.emit('app:shutting_down', { message: 'EasyMC Server Agent is shutting down...' });

    try {
      if (serverManager.getStatus() === 'running') {
        await serverManager.stop();
      }
    } catch (err) {
      console.warn('[App] Failed to stop Minecraft server:', err.message);
    }

    terminalManager.destroy();
    chatMonitor.destroy();
    schedulerManager?.destroy();

    server.close(() => {
      console.log('[App] HTTP server closed.');
      process.exit(0);
    });

    setTimeout(() => process.exit(0), 5000);
  });
};
