/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Hangar adapter — PaperMC's plugin repository (hangar.papermc.io).
 * Public read API, no key required. Plugins only.
 * Only versions with a Hangar-hosted direct download are installable;
 * externally-hosted versions (e.g. GitHub release pages) are skipped
 * because they do not point at a jar file.
 */
const axios = require('axios');

class HangarAdapter {
  constructor(config = {}, cache) {
    this.id = 'hangar';
    this.name = 'Hangar';
    this.baseUrl = 'https://hangar.papermc.io/api/v1';
    this.cache = cache;
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 15000,
      headers: {
        'User-Agent': config.userAgent || 'EasyMC_Server_Agent/1.0',
      },
    });
  }

  get enabled() {
    return true;
  }

  sourceInfo() {
    return {
      id: this.id,
      name: this.name,
      enabled: true,
      supports: ['Plugins'],
      requiresKey: false,
    };
  }

  async search({ query = '', type = 'All' } = {}) {
    if (type !== 'All' && type !== 'Plugins') return [];

    const params = { limit: 20 };
    const trimmed = query.trim();
    if (trimmed) params.query = trimmed;
    else params.sort = 'downloads'; // Browse mode: most downloaded first.

    const cacheKey = `hangar:search:${JSON.stringify(params)}`;
    const data = await this.cache.wrap(cacheKey, async () => {
      const response = await this.client.get('/projects', { params });
      return response.data;
    });

    return (data.result || []).map(project => this.normalizeProject(project));
  }

  async getProject(projectId) {
    const data = await this.cache.wrap(`hangar:project:${projectId}`, async () => {
      const response = await this.client.get(`/projects/${encodeURIComponent(projectId)}`);
      return response.data;
    });
    return this.normalizeProject(data, { detailed: true });
  }

  async listFiles(projectId) {
    const data = await this.cache.wrap(`hangar:versions:${projectId}`, async () => {
      const response = await this.client.get(`/projects/${encodeURIComponent(projectId)}/versions`, {
        params: { limit: 20 },
      });
      return response.data;
    });

    return (data.result || [])
      .map(version => this.normalizeVersion(projectId, version))
      .filter(Boolean);
  }

  async resolveFile({ projectId, fileId }) {
    const files = await this.listFiles(projectId);
    if (!files.length) {
      throw new Error('No Hangar-hosted downloads were found for this project.');
    }
    if (fileId) {
      const match = files.find(file => file.fileId === fileId || file.versionId === fileId);
      if (match) return match;
    }
    return files[0];
  }

  normalizeProject(project, { detailed = false } = {}) {
    const owner = project.namespace?.owner || '';
    const slug = project.namespace?.slug || project.name;
    return {
      source: this.id,
      sourceName: this.name,
      sourceId: slug,
      slug,
      type: 'Plugins',
      name: project.name,
      summary: project.description || '',
      descriptionHtml: detailed ? (project.mainPageContent || null) : null,
      iconUrl: project.avatarUrl || null,
      websiteUrl: `https://hangar.papermc.io/${owner}/${slug}`,
      downloads: project.stats?.downloads || 0,
      follows: project.stats?.stars || 0,
      categories: project.category ? [project.category] : [],
      loaders: project.supportedPlatforms || ['Paper'],
      gameVersions: [],
      license: project.settings?.license?.type || null,
      updatedAt: project.lastUpdated || null,
      status: 'API',
    };
  }

  normalizeVersion(projectId, version) {
    // Pick the best platform download: prefer PAPER, then any direct file.
    const downloads = version.downloads || {};
    const platform = downloads.PAPER
      ? 'PAPER'
      : Object.keys(downloads).find(key => downloads[key]?.downloadUrl);
    const entry = platform ? downloads[platform] : null;
    // External-only versions point at release pages, not jars — skip them.
    if (!entry?.downloadUrl) return null;

    const gameVersions = version.platformDependencies?.[platform] || [];
    return {
      source: this.id,
      projectId: String(projectId),
      versionId: String(version.id),
      fileId: String(version.id),
      name: entry.fileInfo?.name || `${projectId}-${version.name}.jar`,
      versionName: version.name,
      versionNumber: version.name,
      gameVersions,
      loaders: [platform.charAt(0) + platform.slice(1).toLowerCase()],
      releaseType: version.channel?.name === 'Release' ? 'release' : 'beta',
      size: entry.fileInfo?.sizeBytes || null,
      hashes: entry.fileInfo?.sha256Hash ? { sha256: entry.fileInfo.sha256Hash } : {},
      downloadUrl: entry.downloadUrl,
      dependencies: [],
      publishedAt: version.createdAt || null,
    };
  }
}

module.exports = HangarAdapter;
