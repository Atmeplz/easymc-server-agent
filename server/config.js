/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * EasyMC Server Agent - default configuration.
 * Users can override these defaults with config.local.json.
 */
module.exports = {
  port: 3000,

  mc: {
    serverDir: './mc-server',
    jarFile: 'server.jar',
    jvmArgs: ['-Xmx2G', '-Xms1G'],
  },

  easymc: {
    // Override built-in plugins source directory (default: <cwd>/.easymc/plugins).
    builtinPluginsDir: '',
  },

  ai: {
    provider: 'openai',
    apiKey: process.env.EASYMC_API_KEY || '',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    temperature: 0.7,
    maxTokens: 2048,
  },

  terminal: {
    historySize: 5000,
    logToFile: true,
  },

  agent: {
    enabled: true,
    trigger: '@agent',
    replyPrefix: '[Agent]',
    maxResponseLength: 30,
    whisperMaxResponseLength: 128,
    requireApproval: false,
    approvalTimeout: 30000,
    maxToolRounds: 50,
    logAllInteractions: true,
    // Note: the player command blacklist lives in permissions/rules.js
    // (PLAYER_BLACKLIST) as the single source of truth.
    chatRegex: '^<(\\w{1,16})>\\s+(.+)',
    ingameMemoryDir: './mc-server/ingame_memory',
    privateMessageCommand: '/agentpm',
  },

  prompts: {
    admin: '',
    player: '',
  },

  ui: {
    // User avatar emoji shown in the sidebar button and chat bubbles.
    // Empty means "pick a random one on the client".
    avatarEmoji: '',
  },

  scheduler: {
    // Recurring tasks: restart / backup / broadcast.
    // Managed by managers/scheduler-manager.js, editable from the UI.
    tasks: [],
  },

  deploy: {
    preferredMirror: 'auto',
    downloadTimeout: 30000,
    autoAcceptEula: true,
  },

  download: {
    enabledSources: ['modrinth', 'core'],
    curseForgeApiKey: process.env.CURSEFORGE_API_KEY || '',
    userAgent: 'EasyMC_Server_Agent/1.0',
    cacheTtlMs: 5 * 60 * 1000,
    maxConcurrentDownloads: 2,
  },

  java: {
    runtimeDir: './java-runtime',
    customPath: '',
    // Note: the MC-version → Java-version mapping lives in
    // managers/java-manager.js (MC_JAVA_MAP) as the single source of truth.
    adoptiumApiBase: 'https://api.adoptium.net/v3',
  },
};
