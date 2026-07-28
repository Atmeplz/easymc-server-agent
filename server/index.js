/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * EasyMC Server Agent Express and Socket.IO entry point.
 */
const express = require('express');
const http = require('http');
const net = require('net');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

// Maximum allowed upload size (10 MB) to prevent disk exhaustion.
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

// Global safety nets: log unexpected errors instead of crashing the process.
process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught exception:', err.message);
  console.error(err.stack);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] Unhandled rejection at:', reason);
});

function loadConfig() {
  const defaults = require('./config');
  const localPath = path.join(process.cwd(), 'config.local.json');
  if (fs.existsSync(localPath)) {
    const local = JSON.parse(fs.readFileSync(localPath, 'utf-8'));
    return deepMerge(defaults, local);
  }
  return defaults;
}

function deepMerge(target, source) {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      result[key] = deepMerge(target[key] || {}, source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

const config = loadConfig();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: ['http://localhost', 'http://127.0.0.1'] },
  maxHttpBufferSize: 1 * 1024 * 1024, // 1MB — sufficient for chat messages and tool args
});

app.use(cors({ origin: ['http://localhost', 'http://127.0.0.1'] }));
// Server jars are 40-60MB and base64 inflates payloads by ~33%, so the core
// replacement route gets a larger body limit. Registered before the general
// parser: body-parser skips requests that already have a parsed body.
app.use('/api/server/core/jar', express.json({ limit: '150mb' }));
app.use(express.json({ limit: '10mb' }));

const clientDist = path.join(process.cwd(), 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
}

const ServerManager = require('./managers/server-manager');
const TerminalManager = require('./managers/terminal-manager');
const JavaManager = require('./managers/java-manager');
const FileGuard = require('./security/file-guard');
const AgentCore = require('./agent/agent-core');
const ChatMonitor = require('./agent/chat-monitor');
const DeployManager = require('./managers/deploy-manager');
const PluginManager = require('./managers/plugin-manager');
const ModManager = require('./managers/mod-manager');
const ChatSessionManager = require('./managers/chat-session-manager');
const DownloadService = require('./download/download-service');
const PluginAutoDeployer = require('./managers/plugin-auto-deployer');
const CoreDetector = require('./managers/core-detector');
const BackupManager = require('./managers/backup-manager');
const SchedulerManager = require('./managers/scheduler-manager');

const javaManager = new JavaManager(config);
const fileGuard = new FileGuard(config);
const terminalManager = new TerminalManager(config);
const deployManager = new DeployManager(config, javaManager);
const coreDetector = new CoreDetector(config);
const pluginAutoDeployer = new PluginAutoDeployer(
  path.resolve(config.mc.serverDir),
  coreDetector,
  { builtinPluginsDir: config.easymc?.builtinPluginsDir || undefined }
);
const serverManager = new ServerManager(config, javaManager, terminalManager, pluginAutoDeployer);
const pluginManager = new PluginManager(path.resolve(config.mc.serverDir));
const modManager = new ModManager(path.resolve(config.mc.serverDir));
const chatSessionManager = new ChatSessionManager(process.cwd());
const downloadService = new DownloadService({ config, deployManager, modManager, pluginManager });
const backupManager = new BackupManager(config, serverManager);
const schedulerManager = new SchedulerManager(config, { serverManager, backupManager });
schedulerManager.start();

const agentCore = new AgentCore(config, { serverManager, terminalManager, fileGuard });
const chatMonitor = new ChatMonitor(
  terminalManager,
  agentCore,
  config,
  path.resolve(config.mc.serverDir),
  serverManager
);

chatMonitor.on('agent:player_request', (data) => {
  io.emit('agent:player_request', data);
});

chatMonitor.on('agent:player_result', (data) => {
  io.emit('agent:player_result', data);
});

chatMonitor.on('agent:player_reply', (data) => {
  io.emit('agent:player_reply', data);
});

downloadService.queue.on('queued', (item) => {
  io.emit('download:queued', item);
});

downloadService.queue.on('progress', (item) => {
  io.emit('download:progress', item);
});

downloadService.queue.on('complete', (item) => {
  io.emit('download:complete', item);
});

downloadService.queue.on('error', (item) => {
  io.emit('download:error', item);
});

downloadService.queue.on('queue', (items) => {
  io.emit('download:queue', { queue: items });
});

const apiRouter = require('./routes/api')({
  config,
  serverManager,
  terminalManager,
  javaManager,
  fileGuard,
  agentCore,
  deployManager,
  modManager,
  pluginManager,
  downloadService,
  pluginAutoDeployer,
  coreDetector,
  backupManager,
  schedulerManager,
});
app.use('/api', apiRouter);

app.get('*', (req, res) => {
  const indexPath = path.join(clientDist, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.sendFile(indexPath);
  } else {
    res.status(404).send('Frontend has not been built. Run npm run build first.');
  }
});

const registerSocketHandlers = require('./socket-handlers');

io.on('connection', (socket) => {
  console.log(`[Socket] Client connected: ${socket.id}`);

  socket.emit('server:status', { status: serverManager.getStatus() });
  socket.emit('terminal:history', { lines: terminalManager.getHistory() });
  socket.emit('chat:sessions', { sessions: chatSessionManager.listSessions() });
  socket.emit('download:queue', { queue: downloadService.queue.list() });

  // Domain handlers live in server/socket-handlers/ (terminal, server
  // control, java, agent files, deploy, resources, chat).
  registerSocketHandlers(socket, {
    io,
    server,
    serverManager,
    terminalManager,
    javaManager,
    fileGuard,
    agentCore,
    chatMonitor,
    deployManager,
    pluginManager,
    modManager,
    chatSessionManager,
    downloadService,
    schedulerManager,
  });

  socket.on('disconnect', () => {
    console.log(`[Socket] Client disconnected: ${socket.id}`);
  });
});
terminalManager.onOutput((line) => {
  io.emit('terminal:output', { line, source: 'mc-server' });
});

serverManager.onStatusChange((status) => {
  io.emit('server:status', { status });
});

const PREFERRED_PORT = config.port || 3000;
const MAX_PORT_ATTEMPTS = 10;

function checkPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.once('close', () => resolve(true)).close();
    });
    tester.listen(port);
  });
}

async function findAvailablePort(startPort, maxAttempts) {
  for (let i = 0; i < maxAttempts; i += 1) {
    const port = startPort + i;
    if (await checkPortAvailable(port)) return port;
  }
  return null;
}

findAvailablePort(PREFERRED_PORT, MAX_PORT_ATTEMPTS).then((port) => {
  if (!port) {
    console.error(`\n  Error: ports ${PREFERRED_PORT}-${PREFERRED_PORT + MAX_PORT_ATTEMPTS - 1} are all in use.`);
    console.error('  Close the process using the port, or change port in config.local.json.\n');
    process.exit(1);
  }

  if (port !== PREFERRED_PORT) {
    console.warn(`[Server] Port ${PREFERRED_PORT} is busy. Switched to ${port}.`);
  }

  // Bind to 127.0.0.1 only — this is a local management tool, not a public service.
  server.listen(port, '127.0.0.1', () => {
    console.log('\n  EasyMC Server Agent started.');
    console.log(`  http://localhost:${port}\n`);
    console.log(`[EasyMC:PORT]${port}`);
  });
});

module.exports = { app, server, io };
