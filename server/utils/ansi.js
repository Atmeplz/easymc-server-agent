/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Shared ANSI escape-sequence regex.
 * Single source of truth — previously duplicated in chat-monitor.js
 * and server-manager.js.
 */
const ANSI_REGEX = /\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g;

module.exports = { ANSI_REGEX };
