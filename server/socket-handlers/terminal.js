/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Terminal domain socket handlers: command input and encoding switch.
 */
module.exports = function registerTerminalHandlers(socket, { serverManager, terminalManager }) {
  socket.on('terminal:input', ({ command }) => {
    serverManager.sendCommand(command);
  });

  socket.on('terminal:encoding', ({ encoding }) => {
    const changed = serverManager.setEncoding(encoding);
    if (changed) {
      // History was decoded with the old charset and cannot be re-decoded;
      // tell the user the switch only applies to new output.
      terminalManager.addOutput(`[EasyMC] 终端编码已切换为 ${encoding}，仅对新输出生效`);
      // Re-emit terminal history with new encoding so the UI refreshes.
      socket.emit('terminal:history', { lines: terminalManager.getHistory() });
    }
  });
};
