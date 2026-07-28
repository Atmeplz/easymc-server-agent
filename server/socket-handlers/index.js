/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Socket handler registry — groups event handlers by domain.
 * Extracted from server/index.js (previously a single ~680-line file).
 * Each domain module receives the socket plus a shared context of
 * managers/services and registers its own listeners.
 */
const registerTerminalHandlers = require('./terminal');
const registerServerControlHandlers = require('./server-control');
const registerJavaHandlers = require('./java');
const registerAgentFileHandlers = require('./agent-files');
const registerDeployHandlers = require('./deploy');
const registerResourceHandlers = require('./resources');
const registerChatHandlers = require('./chat');

function registerSocketHandlers(socket, ctx) {
  registerTerminalHandlers(socket, ctx);
  registerServerControlHandlers(socket, ctx);
  registerJavaHandlers(socket, ctx);
  registerAgentFileHandlers(socket, ctx);
  registerDeployHandlers(socket, ctx);
  registerResourceHandlers(socket, ctx);
  registerChatHandlers(socket, ctx);
}

module.exports = registerSocketHandlers;
