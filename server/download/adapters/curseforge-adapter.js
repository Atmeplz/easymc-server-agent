/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * CurseForge adapter — official CurseForge API v1.
 * Requires an API key (config.download.curseForgeApiKey or the
 * CURSEFORGE_API_KEY env var); the adapter stays disabled without one.
 * API docs: https://docs.curseforge.com/rest-api/
 * Minecraft gameId = 432; classId 6 = Mods, classId 5 = Bukkit Plugins.
 */
const axios = require('axios');

const GAME_ID = 432;
const CLASS_IDS = { Mods: 6, Plugins: 5 };
const RELEASE_TYPES = { 1: 'release', 2: 'beta', 3: 'alpha' };

class CurseForgeAdapter {
  constructor(config = {}, cache) {
    this.id = 'curseforge';
    this.name = 'CurseForge';
    this.apiKey = config.curseForgeApiKey || '';
    this.cache = cache;
    this.client = axios.create({
      baseURL: 'https://api.curseforge.com/v1',
      timeout: 15000,
      headers: {
        'x-api-key': this.apiKey,
        'User-Agent': config.userAgent || 'EasyMC_Server_Agent/1.0',
      },
    });
  }

  get enabled() {
    return Boolean(this.apiKey);
  }

  sourceInfo() {
    return {
      id: this.id,
      name: this.name,
      enabled: this.enabled,
      reason: this.enabled ? undefined : 'CurseForge API key is not configured.',
      supports: ['Mods', 'Plugins'],
      requiresKey: true,
    };
  }

  async search({ query = '', type = 'All', gameVersion = '' } = {}) {
    if (!this.enabled) return [];

    const params = {
      gameId: GAME_ID,
      pageSize: 20,
      sortField: 2, // Popularity
      sortOrder: 'desc',
    };
    const trimmed = query.trim();
    if (trimmed) params.searchFilter = trimmed;
    if (CLASS_IDS[type]) params.classId = CLASS_IDS[type];
    if (gameVersion) params.gameVersion = gameVersion;

    const cacheKey = `curseforge:search:${JSON.stringify(params)}`;
    const data = await this.cache.wrap(cacheKey, async () => {
      const response = await this.client.get('/mods/search', { params });
      return response.data;
    });

    return (data.data || []).map(mod => this.normalizeMod(mod));
  }

  async getProject(projectId) {
    const data = await this.cache.wrap(`curseforge:project:${projectId}`, async () => {
      const response = await this.client.get(`/mods/${encodeURIComponent(projectId)}`);
      return response.data;
    });
    return this.normalizeMod(data.data, { detailed: true });
  }

  async listFiles(projectId, { gameVersion = '' } = {}) {
    const params = { pageSize: 20 };
    if (gameVersion) params.gameVersion = gameVersion;

    const cacheKey = `curseforge:files:${projectId}:${JSON.stringify(params)}`;
    const data = await this.cache.wrap(cacheKey, async () => {
      const response = await this.client.get(`/mods/${encodeURIComponent(projectId)}/files`, { params });
      return response.data;
    });

    return (data.data || [])
      // Files without a downloadUrl are distribution-restricted.
      .filter(file => file.downloadUrl)
      .map(file => this.normalizeFile(projectId, file));
  }

  async resolveFile({ projectId, fileId, gameVersion = '' }) {
    const files = await this.listFiles(projectId, { gameVersion });
    if (!files.length) {
      throw new Error('No downloadable CurseForge files were found.');
    }
    if (fileId) {
      const match = files.find(file => file.fileId === fileId || file.versionId === fileId);
      if (match) return match;
    }
    return files[0];
  }

  normalizeMod(mod, { detailed = false } = {}) {
    const isPlugin = mod.classId === CLASS_IDS.Plugins;
    return {
      source: this.id,
      sourceName: this.name,
      sourceId: String(mod.id),
      slug: mod.slug || String(mod.id),
      type: isPlugin ? 'Plugins' : 'Mods',
      name: mod.name,
      summary: mod.summary || '',
      descriptionHtml: null,
      iconUrl: mod.logo?.thumbnailUrl || mod.logo?.url || null,
      websiteUrl: mod.links?.websiteUrl || null,
      downloads: mod.downloadCount || 0,
      follows: mod.thumbsUpCount || 0,
      categories: (mod.categories || []).map(c => c.name),
      loaders: (mod.latestFilesIndexes || []).map(i => i.modLoader).filter(Boolean),
      gameVersions: (mod.latestFilesIndexes || []).map(i => i.gameVersion).filter(Boolean),
      license: null,
      updatedAt: mod.dateModified || null,
      status: 'API',
    };
  }

  normalizeFile(projectId, file) {
    const sha1 = (file.hashes || []).find(h => h.algo === 1)?.value;
    return {
      source: this.id,
      projectId: String(projectId),
      versionId: String(file.id),
      fileId: String(file.id),
      name: file.fileName,
      versionName: file.displayName || file.fileName,
      versionNumber: file.displayName || file.fileName,
      gameVersions: file.gameVersions || [],
      loaders: [],
      releaseType: RELEASE_TYPES[file.releaseType] || 'unknown',
      size: file.fileLength || null,
      hashes: sha1 ? { sha1 } : {},
      downloadUrl: file.downloadUrl,
      dependencies: (file.dependencies || []).map(dep => ({
        source: this.id,
        projectId: String(dep.modId),
        required: dep.relationType === 3,
        type: 'required',
      })),
      publishedAt: file.fileDate || null,
    };
  }
}

module.exports = CurseForgeAdapter;
