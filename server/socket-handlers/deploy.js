/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Deploy domain socket handlers: core types, version lists, one-click
 * deployment and deployment status.
 */
module.exports = function registerDeployHandlers(socket, { deployManager }) {
  socket.on('deploy:get_types', () => {
    socket.emit('deploy:types', deployManager.getCoreTypes());
  });

  socket.on('deploy:get_versions', async ({ coreType }) => {
    try {
      const versions = await deployManager.getVersionList(coreType);
      socket.emit('deploy:versions', { coreType, versions });
    } catch (err) {
      socket.emit('deploy:error', { error: err.message });
    }
  });

  socket.on('deploy:start', async ({ coreType, version }) => {
    const onStep = (data) => socket.emit('deploy:step', data);
    const onProgress = (data) => socket.emit('deploy:progress', data);
    const onJavaProgress = (data) => socket.emit('deploy:java_progress', data);

    deployManager.on('deploy:step', onStep);
    deployManager.on('deploy:progress', onProgress);
    deployManager.on('deploy:java_progress', onJavaProgress);

    try {
      const result = await deployManager.deploy({ coreType, version });
      socket.emit('deploy:complete', result);
    } catch (err) {
      socket.emit('deploy:error', { error: err.message });
    } finally {
      deployManager.off('deploy:step', onStep);
      deployManager.off('deploy:progress', onProgress);
      deployManager.off('deploy:java_progress', onJavaProgress);
    }
  });

  socket.on('deploy:status', () => {
    socket.emit('deploy:is_deployed', { deployed: deployManager.isDeployed() });
  });
};
