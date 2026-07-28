/*
 * AI maintenance note: Keep all code comments in English.
 */
// Tests for server/managers/terminal-manager.js — the ring buffer that
// backs all terminal history. Log-file output is disabled in every test.
import { describe, it, expect } from 'vitest';

const TerminalManager = require('../managers/terminal-manager');

function makeManager(size = 3) {
  return new TerminalManager({ terminal: { historySize: size, logToFile: false } });
}

describe('TerminalManager ring buffer', () => {
  it('returns entries in insertion order', () => {
    const tm = makeManager(5);
    tm.addOutput('a');
    tm.addOutput('b');
    tm.addOutput('c');
    expect(tm.getHistory()).toEqual(['a', 'b', 'c']);
    tm.destroy();
  });

  it('evicts the oldest entry when full, keeping order', () => {
    const tm = makeManager(3);
    for (const line of ['l1', 'l2', 'l3', 'l4', 'l5']) tm.addOutput(line);
    expect(tm.getHistory()).toEqual(['l3', 'l4', 'l5']);
    expect(tm.count).toBe(3);
    tm.destroy();
  });

  it('keeps order across multiple wrap-arounds', () => {
    const tm = makeManager(2);
    for (let i = 1; i <= 9; i++) tm.addOutput(`n${i}`);
    expect(tm.getHistory()).toEqual(['n8', 'n9']);
    tm.destroy();
  });

  it('getRecentLines returns only the latest N lines', () => {
    const tm = makeManager(10);
    for (let i = 1; i <= 6; i++) tm.addOutput(`x${i}`);
    expect(tm.getRecentLines(2)).toEqual(['x5', 'x6']);
    tm.destroy();
  });

  it('searchHistory filters by keyword', () => {
    const tm = makeManager(10);
    tm.addOutput('[INFO] player joined');
    tm.addOutput('[WARN] something');
    tm.addOutput('[INFO] player left');
    expect(tm.searchHistory('player')).toEqual(['[INFO] player joined', '[INFO] player left']);
    tm.destroy();
  });

  it('clearHistory empties the buffer and allows reuse', () => {
    const tm = makeManager(3);
    tm.addOutput('a');
    tm.clearHistory();
    expect(tm.getHistory()).toEqual([]);
    tm.addOutput('b');
    expect(tm.getHistory()).toEqual(['b']);
    tm.destroy();
  });

  it('notifies listeners and stops after cleanup', () => {
    const tm = makeManager(5);
    const seen = [];
    const off = tm.onOutput(line => seen.push(line));
    tm.addOutput('first');
    off();
    tm.addOutput('second');
    expect(seen).toEqual(['first']);
    tm.destroy();
  });

  it('a throwing listener does not break addOutput', () => {
    const tm = makeManager(5);
    tm.onOutput(() => { throw new Error('boom'); });
    expect(() => tm.addOutput('ok')).not.toThrow();
    expect(tm.getHistory()).toEqual(['ok']);
    tm.destroy();
  });

  it('ignores output after destroy', () => {
    const tm = makeManager(5);
    tm.destroy();
    tm.addOutput('late');
    expect(tm.getRecentLines()).toEqual([]);
  });
});
