/*
 * AI maintenance note: Keep all code comments in English.
 */
// Tests for server/security/file-guard.js — path safety validation for
// AI-driven file access. Security-critical: regressions let the agent
// read secrets or escape the workspace.
import { describe, it, expect } from 'vitest';

const path = require('path');
const FileGuard = require('../security/file-guard');

const guard = new FileGuard({});
const root = process.cwd();

describe('FileGuard.validate', () => {
  it('allows reading regular files inside the workspace', () => {
    expect(guard.validate('package.json', 'read').allowed).toBe(true);
    expect(guard.validate('server/config.js', 'read').allowed).toBe(true);
  });

  it('rejects paths escaping the workspace root', () => {
    const result = guard.validate('../outside.txt', 'read');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('工作区');
  });

  it('rejects absolute paths outside the workspace', () => {
    const outside = path.resolve(root, '..', 'definitely-outside.txt');
    expect(guard.validate(outside, 'read').allowed).toBe(false);
  });

  it('rejects blocked directories', () => {
    expect(guard.validate('node_modules/express/package.json', 'read').allowed).toBe(false);
    expect(guard.validate('.git/config', 'read').allowed).toBe(false);
    expect(guard.validate('client/node_modules/vite/package.json', 'read').allowed).toBe(false);
  });

  it('rejects blocked sensitive files', () => {
    expect(guard.validate('config.local.json', 'read').allowed).toBe(false);
    expect(guard.validate('.gitignore', 'read').allowed).toBe(false);
  });

  it('rejects writing root-level JS/JSON config files', () => {
    expect(guard.validate('package.json', 'write').allowed).toBe(false);
    expect(guard.validate('start.js', 'write').allowed).toBe(false);
  });

  it('allows writing new files inside allowed directories', () => {
    // Write mode must not require the file to exist.
    expect(guard.validate('mc-server/__write_test__.txt', 'write').allowed).toBe(true);
  });

  it('rejects reading non-existent paths', () => {
    const result = guard.validate('mc-server/__does_not_exist__.txt', 'read');
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain('不存在');
  });
});

describe('FileGuard.listWorkspaceFiles', () => {
  it('excludes sensitive top-level directories', () => {
    const names = guard.listWorkspaceFiles().map(e => e.name);
    expect(names).not.toContain('node_modules');
    expect(names).not.toContain('.git');
    expect(names).not.toContain('client');
    expect(names).toContain('server');
  });

  it('returns an empty list for a missing sub-directory', () => {
    expect(guard.listWorkspaceFiles('__no_such_dir__')).toEqual([]);
  });
});
