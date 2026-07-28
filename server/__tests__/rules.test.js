/*
 * AI maintenance note: Keep all code comments in English.
 */
// Tests for server/permissions/rules.js — player command blacklist and
// OP-level permission rules. These guard the in-game @agent command path,
// so regressions here are security-critical.
import { describe, it, expect } from 'vitest';

const { checkPermission, isBlacklisted, PLAYER_BLACKLIST } = require('../permissions/rules');

const op = (level) => ({ level, isOp: level > 0 });

describe('isBlacklisted', () => {
  it('blocks single-word entries used as the command base', () => {
    expect(isBlacklisted('op')).toBe(true);
    expect(isBlacklisted('op Steve')).toBe(true);
    expect(isBlacklisted('deop Steve')).toBe(true);
    expect(isBlacklisted('ban Steve')).toBe(true);
    expect(isBlacklisted('stop')).toBe(true);
    expect(isBlacklisted('reload')).toBe(true);
    expect(isBlacklisted('save-off')).toBe(true);
    expect(isBlacklisted('defaultgamemode')).toBe(true);
  });

  it('blocks multi-word prefix entries exactly', () => {
    expect(isBlacklisted('whitelist off')).toBe(true);
  });

  it('does not block similar but different commands', () => {
    expect(isBlacklisted('whitelist on')).toBe(false);
    expect(isBlacklisted('whitelist add Steve')).toBe(false);
    expect(isBlacklisted('whitelist')).toBe(false);
    expect(isBlacklisted('say hello')).toBe(false);
    expect(isBlacklisted('list')).toBe(false);
  });

  it('matches on word boundaries, not string prefixes', () => {
    // 'open' must not be caught by the 'op' entry.
    expect(isBlacklisted('open door')).toBe(false);
    expect(isBlacklisted('stopsound')).toBe(false);
  });

  it('is case-insensitive and trims whitespace', () => {
    expect(isBlacklisted('  OP   Steve ')).toBe(true);
    expect(isBlacklisted('Whitelist   Off')).toBe(true);
  });
});

describe('checkPermission', () => {
  it('always denies blacklisted commands, even for OP level 4', () => {
    const result = checkPermission('op Steve', op(4));
    expect(result.allowed).toBe(false);
  });

  it('allows query commands for non-OP players', () => {
    expect(checkPermission('list', op(0)).allowed).toBe(true);
    expect(checkPermission('seed', op(0)).allowed).toBe(true);
  });

  it('enforces OP levels for tiered commands', () => {
    expect(checkPermission('tp Steve Alex', op(0)).allowed).toBe(false);
    expect(checkPermission('tp Steve Alex', op(1)).allowed).toBe(true);
    expect(checkPermission('gamemode creative Steve', op(1)).allowed).toBe(false);
    expect(checkPermission('gamemode creative Steve', op(2)).allowed).toBe(true);
    expect(checkPermission('kick Steve', op(2)).allowed).toBe(false);
    expect(checkPermission('kick Steve', op(3)).allowed).toBe(true);
    expect(checkPermission('gamerule keepInventory true', op(3)).allowed).toBe(false);
    expect(checkPermission('gamerule keepInventory true', op(4)).allowed).toBe(true);
  });

  it('requires OP 2+ for unknown commands', () => {
    expect(checkPermission('someplugincommand', op(1)).allowed).toBe(false);
    expect(checkPermission('someplugincommand', op(2)).allowed).toBe(true);
  });

  it('strips leading slashes before matching', () => {
    expect(checkPermission('/list', op(0)).allowed).toBe(true);
    expect(checkPermission('//op Steve', op(4)).allowed).toBe(false);
  });

  it('exports the blacklist as a Set', () => {
    expect(PLAYER_BLACKLIST instanceof Set).toBe(true);
    expect(PLAYER_BLACKLIST.has('op')).toBe(true);
  });
});
