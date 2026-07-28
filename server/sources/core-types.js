/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Canonical Minecraft server core type definitions.
 * Single source of truth shared by DeployManager (deploy wizard display)
 * and CoreAdapter (download center metadata).
 *
 * - name/desc: Chinese labels for the deploy wizard (deploy:types socket event)
 * - displayName/summary/sourceName/loaders: download center metadata
 */
const CORE_TYPES = [
  {
    id: 'vanilla',
    name: 'Vanilla 原版',
    desc: 'Mojang 官方原版服务端',
    displayName: 'Vanilla',
    summary: 'Official Mojang server jar.',
    sourceName: 'Mojang',
    loaders: ['Vanilla'],
  },
  {
    id: 'paper',
    name: 'Paper',
    desc: '高性能 Paper 服务端（兼容 Spigot 插件）',
    displayName: 'Paper',
    summary: 'High-performance Bukkit-compatible server core.',
    sourceName: 'PaperMC',
    loaders: ['Paper', 'Bukkit', 'Spigot'],
  },
  {
    id: 'purpur',
    name: 'Purpur',
    desc: 'Paper 的增强分支，更多配置选项',
    displayName: 'Purpur',
    summary: 'Paper fork with additional configuration and gameplay options.',
    sourceName: 'Purpur',
    loaders: ['Purpur', 'Paper', 'Bukkit'],
  },
  {
    id: 'fabric',
    name: 'Fabric',
    desc: '轻量模组加载器',
    displayName: 'Fabric',
    summary: 'Lightweight mod loader server.',
    sourceName: 'Fabric',
    loaders: ['Fabric'],
  },
  {
    id: 'forge',
    name: 'Forge',
    desc: '老牌模组加载器，生态最大',
    displayName: 'Forge',
    summary: 'Classic Minecraft mod loader server.',
    sourceName: 'Forge',
    loaders: ['Forge'],
  },
];

const CORE_TYPE_MAP = Object.fromEntries(CORE_TYPES.map(t => [t.id, t]));

module.exports = { CORE_TYPES, CORE_TYPE_MAP };
