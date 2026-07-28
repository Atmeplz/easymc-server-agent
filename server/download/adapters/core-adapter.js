/*
 * AI maintenance note: Keep all code comments in English.
 */

const { CORE_TYPES, CORE_TYPE_MAP } = require('../../sources/core-types');

// Download-center view of a canonical core type entry.
function toMeta(entry) {
  return {
    name: entry.displayName,
    summary: entry.summary,
    sourceName: entry.sourceName,
    loaders: entry.loaders,
  };
}

class CoreAdapter {
  constructor(deployManager, cache) {
    this.id = 'core';
    this.name = 'Server Core';
    this.deployManager = deployManager;
    this.cache = cache;
  }

  get enabled() {
    return Boolean(this.deployManager);
  }

  sourceInfo() {
    return {
      id: this.id,
      name: this.name,
      enabled: this.enabled,
      supports: ['Server Core'],
      requiresKey: false,
    };
  }

  async search({ query = '', type = 'All' } = {}) {
    if (type !== 'All' && type !== 'Server Core') return [];
    const normalizedQuery = query.trim().toLowerCase();
    return CORE_TYPES
      .filter(entry => {
        if (!normalizedQuery) return true;
        return entry.id.includes(normalizedQuery)
          || entry.displayName.toLowerCase().includes(normalizedQuery)
          || entry.summary.toLowerCase().includes(normalizedQuery);
      })
      .map(entry => this.normalizeCore(entry.id, toMeta(entry)));
  }

  async getProject(coreType) {
    const entry = CORE_TYPE_MAP[coreType];
    if (!entry) throw new Error(`Unsupported core type: ${coreType}`);
    return this.normalizeCore(coreType, toMeta(entry));
  }

  async listFiles(coreType) {
    const entry = CORE_TYPE_MAP[coreType];
    if (!entry) throw new Error(`Unsupported core type: ${coreType}`);
    const meta = toMeta(entry);

    const versions = await this.cache.wrap(`core:versions:${coreType}`, () =>
      this.deployManager.getVersionList(coreType)
    );

    return (versions || []).slice(0, 40).map(version => {
      const versionId = typeof version === 'string' ? version : version.id;
      return {
        source: this.id,
        projectId: coreType,
        fileId: `${coreType}:${versionId}`,
        name: `${meta.name} ${versionId}`,
        versionName: versionId,
        versionNumber: versionId,
        gameVersions: [versionId],
        loaders: meta.loaders,
        releaseType: 'release',
        size: null,
        hashes: {},
        downloadUrl: null,
        dependencies: [],
        publishedAt: version.releaseTime || null,
        coreType,
        coreVersion: versionId,
      };
    });
  }

  async resolveFile({ projectId, fileId }) {
    const files = await this.listFiles(projectId);
    if (fileId) {
      const match = files.find(file => file.fileId === fileId || file.versionNumber === fileId);
      if (match) return match;
    }
    if (!files.length) throw new Error(`No versions were found for ${projectId}.`);
    return files[0];
  }

  normalizeCore(id, meta) {
    return {
      source: this.id,
      sourceName: meta.sourceName,
      sourceId: id,
      slug: id,
      type: 'Server Core',
      name: meta.name,
      summary: meta.summary,
      descriptionHtml: null,
      iconUrl: null,
      websiteUrl: null,
      downloads: null,
      follows: null,
      categories: meta.loaders,
      loaders: meta.loaders,
      gameVersions: [],
      license: null,
      updatedAt: null,
      status: 'Available',
    };
  }
}

module.exports = CoreAdapter;
