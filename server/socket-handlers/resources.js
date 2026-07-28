/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Resource domain socket handlers: plugin and mod management.
 * Plugins and mods stay separate concepts (per project decision),
 * they only share this registration module.
 */
module.exports = function registerResourceHandlers(socket, { pluginManager, modManager }) {
  socket.on('plugin:list', async () => {
    const plugins = await pluginManager.listPlugins();
    socket.emit('plugin:list', { plugins });
  });

  socket.on('plugin:install', async ({ url }) => {
    try {
      const result = await pluginManager.installFromUrl(url);
      const plugins = await pluginManager.listPlugins();
      socket.emit('plugin:installed', result);
      socket.emit('plugin:list', { plugins });
    } catch (err) {
      socket.emit('plugin:error', { error: err.message });
    }
  });

  socket.on('plugin:toggle', async ({ name, enabled }) => {
    const result = await pluginManager.togglePlugin(name, enabled);
    const plugins = await pluginManager.listPlugins();
    socket.emit('plugin:toggled', result);
    socket.emit('plugin:list', { plugins });
  });

  socket.on('plugin:remove', async ({ name }) => {
    const result = await pluginManager.removePlugin(name);
    const plugins = await pluginManager.listPlugins();
    socket.emit('plugin:removed', result);
    socket.emit('plugin:list', { plugins });
  });

  socket.on('mod:list', async () => {
    const mods = await modManager.listMods();
    socket.emit('mod:list', { mods });
  });

  socket.on('mod:install', async ({ url }) => {
    try {
      const result = await modManager.installFromUrl(url);
      const mods = await modManager.listMods();
      socket.emit('mod:installed', result);
      socket.emit('mod:list', { mods });
    } catch (err) {
      socket.emit('mod:error', { error: err.message });
    }
  });

  socket.on('mod:toggle', async ({ name, enabled }) => {
    const result = await modManager.toggleMod(name, enabled);
    const mods = await modManager.listMods();
    socket.emit('mod:toggled', result);
    socket.emit('mod:list', { mods });
  });

  socket.on('mod:remove', async ({ name }) => {
    const result = await modManager.removeMod(name);
    const mods = await modManager.listMods();
    socket.emit('mod:removed', result);
    socket.emit('mod:list', { mods });
  });
};
