/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Spiget adapter — SpigotMC plugin repository via the public Spiget API v2.
 * No API key required. Plugins only.
 * API docs: https://spiget.org/documentation/ (swagger)
 */
const axios = require('axios');

class SpigetAdapter {
  constructor(config = {}, cache) {
    this.id = 'spiget';
    this.name = 'Spiget';
    this.baseUrl = 'https://api.spiget.org/v2';
    this.cache = cache;
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 15000,
      headers: {
        // Spiget requires a descriptive User-Agent.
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

    const trimmed = query.trim();
    const cacheKey = `spiget:search:${trimmed}`;
    const resources = await this.cache.wrap(cacheKey, async () => {
      if (trimmed) {
        const response = await this.client.get(`/search/resources/${encodeURIComponent(trimmed)}`, {
          params: { field: 'name', size: 20 },
        });
        return response.data;
      }
      // No query: browse the most downloaded plugins instead.
      const response = await this.client.get('/resources', {
        params: { size: 20, sort: '-downloads' },
      });
      return response.data;
    });

    return (resources || [])
      // Premium and externally-hosted resources cannot be downloaded
      // through the API, so they would only produce dead installs.
      .filter(r => !r.premium && !r.external)
      .map(r => this.normalizeResource(r));
  }

  async getProject(projectId) {
    const data = await this.cache.wrap(`spiget:project:${projectId}`, async () => {
      const response = await this.client.get(`/resources/${encodeURIComponent(projectId)}`);
      return response.data;
    });
    return this.normalizeResource(data, { detailed: true });
  }

  async listFiles(projectId) {
    const [versions, resource] = await Promise.all([
      this.cache.wrap(`spiget:versions:${projectId}`, async () => {
        const response = await this.client.get(`/resources/${encodeURIComponent(projectId)}/versions`, {
          params: { size: 20, sort: '-releaseDate' },
        });
        return response.data;
      }),
      // Also fetch the resource (cached) so downloaded jars get a
      // descriptive, collision-free file name instead of "1.5.jar".
      this.cache.wrap(`spiget:raw:${projectId}`, async () => {
        const response = await this.client.get(`/resources/${encodeURIComponent(projectId)}`);
        return response.data;
      }).catch(() => null),
    ]);

    const baseName = resource?.name
      ? resource.name.replace(/[^\w\-.]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
      : String(projectId);

    return (versions || []).map(version => this.normalizeVersion(projectId, version, baseName));
  }

  async resolveFile({ projectId, fileId }) {
    const files = await this.listFiles(projectId);
    if (!files.length) {
      throw new Error('No downloadable Spiget files were found.');
    }
    if (fileId) {
      const match = files.find(file => file.fileId === fileId || file.versionId === fileId);
      if (match) return match;
    }
    return files[0];
  }

  normalizeResource(resource, { detailed = false } = {}) {
    const iconUrl = resource.icon?.url
      ? `${this.baseUrl}/${resource.icon.url.replace(/^\/+/, '')}`
      : null;
    return {
      source: this.id,
      sourceName: this.name,
      sourceId: String(resource.id),
      slug: String(resource.id),
      type: 'Plugins',
      name: resource.name,
      summary: resource.tag || '',
      descriptionHtml: detailed ? (resource.description || null) : null,
      iconUrl,
      websiteUrl: `https://www.spigotmc.org/resources/${resource.id}/`,
      downloads: resource.downloads || 0,
      follows: resource.likes || 0,
      categories: resource.category ? [String(resource.category)] : [],
      loaders: ['Spigot', 'Bukkit', 'Paper'],
      gameVersions: resource.testedVersions || [],
      license: null,
      updatedAt: resource.updateDate ? new Date(resource.updateDate * 1000).toISOString() : null,
      status: 'API',
    };
  }

  normalizeVersion(projectId, version, baseName) {
    return {
      source: this.id,
      projectId: String(projectId),
      versionId: String(version.id),
      fileId: String(version.id),
      name: `${baseName || projectId}-${version.name || version.id}.jar`,
      versionName: version.name || String(version.id),
      versionNumber: version.name || String(version.id),
      gameVersions: [],
      loaders: ['Spigot', 'Bukkit', 'Paper'],
      releaseType: 'release',
      size: null,
      hashes: {},
      // The plain /download endpoint 302-redirects to spigotmc.org, which
      // is behind Cloudflare and answers 403 to non-browser clients.
      // The /download/proxy endpoint serves the file directly (rate-limited,
      // fine for a single-user local tool).
      downloadUrl: `${this.baseUrl}/resources/${encodeURIComponent(projectId)}/versions/${version.id}/download/proxy`,
      dependencies: [],
      publishedAt: version.releaseDate ? new Date(version.releaseDate * 1000).toISOString() : null,
    };
  }
}

module.exports = SpigetAdapter;
