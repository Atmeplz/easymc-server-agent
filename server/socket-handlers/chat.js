/*
 * AI maintenance note: Keep all code comments in English.
 */
/**
 * Chat domain socket handlers: session management, agent conversation,
 * confirmation flow and interruption.
 *
 * Per-socket state (activeChatRun) lives in this closure, preserving the
 * exact behavior of the old monolithic index.js. A dedicated disconnect
 * listener performs best-effort cleanup; index.js keeps its own listener
 * for logging (multiple listeners are supported).
 */
module.exports = function registerChatHandlers(socket, { agentCore, chatSessionManager }) {
  let activeChatRun = null;

  const stopActiveChatRun = () => {
    if (!activeChatRun) return;
    activeChatRun.interrupted = true;
    activeChatRun.cancelConfirm?.();
    activeChatRun.controller.abort();
  };

  const emitChatSessions = () => {
    socket.emit('chat:sessions', { sessions: chatSessionManager.listSessions() });
  };

  const emitChatSession = (session) => {
    socket.emit('chat:session_current', {
      session,
      sessions: chatSessionManager.listSessions(),
    });
  };

  socket.on('agent:interrupt', ({ sessionId } = {}) => {
    if (!activeChatRun) {
      socket.emit('chat:interrupted', { sessionId });
      return;
    }
    if (sessionId && activeChatRun.sessionId && sessionId !== activeChatRun.sessionId) {
      return;
    }

    const interruptedSessionId = activeChatRun.sessionId;
    stopActiveChatRun();
    socket.emit('chat:interrupted', { sessionId: interruptedSessionId });
  });

  socket.on('chat:sessions:list', () => {
    emitChatSessions();
  });

  socket.on('chat:session:create', ({ title } = {}) => {
    const session = chatSessionManager.createSession(title || 'New chat');
    emitChatSession(session);
  });

  socket.on('chat:session:load', ({ sessionId }) => {
    const session = chatSessionManager.getSession(sessionId);
    if (session) {
      emitChatSession(session);
    } else {
      socket.emit('chat:error', { error: 'The chat session no longer exists.' });
      emitChatSessions();
    }
  });

  socket.on('chat:session:delete', ({ sessionId }) => {
    chatSessionManager.deleteSession(sessionId);
    emitChatSessions();
    socket.emit('chat:session_current', {
      session: null,
      sessions: chatSessionManager.listSessions(),
    });
  });

  socket.on('chat:session:rename', ({ sessionId, title }) => {
    const session = chatSessionManager.renameSession(sessionId, title);
    if (session) {
      emitChatSession(session);
    } else {
      socket.emit('chat:error', { error: 'The chat session no longer exists.' });
      emitChatSessions();
    }
  });

  socket.on('chat:message', async ({ text, sessionId }) => {
    const prompt = typeof text === 'string' ? text.trim() : '';
    if (!prompt) return;

    const ensured = chatSessionManager.ensureSession(sessionId);
    chatSessionManager.appendMessage(ensured.id, {
      role: 'user',
      content: prompt,
    });

    let activeSession = chatSessionManager.getSession(ensured.id);
    emitChatSession(activeSession);

    if (!agentCore.isAvailable()) {
      const reply = 'AI Agent is not configured. Add an API key in settings or config.local.json.';
      chatSessionManager.appendMessage(activeSession.id, {
        role: 'assistant',
        content: reply,
      });
      activeSession = chatSessionManager.getSession(activeSession.id);
      emitChatSession(activeSession);
      socket.emit('chat:reply', { sessionId: activeSession.id, text: reply, done: true });
      return;
    }

    stopActiveChatRun();

    const runController = new AbortController();
    const chatRun = {
      sessionId: activeSession.id,
      controller: runController,
      interrupted: false,
      cancelConfirm: null,
    };
    activeChatRun = chatRun;

    try {
      const onConfirm = ({ command, reason }) => new Promise((resolve) => {
        if (runController.signal.aborted) {
          resolve(false);
          return;
        }

        const confirmId = `confirm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        let settled = false;
        let timer = null;

        const finish = (confirmed, options = {}) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          socket.off('agent:confirm_response', onResponse);
          if (activeChatRun === chatRun) {
            activeChatRun.cancelConfirm = null;
          }

          if (options.timeout || options.cancelled) {
            socket.emit('agent:confirm_timeout', { sessionId: activeSession.id, confirmId });
          } else {
            chatSessionManager.appendMessage(activeSession.id, {
              role: 'user',
              content: confirmed ? 'Confirmed execution' : 'Canceled execution',
              confirmationFor: confirmId,
            });
            activeSession = chatSessionManager.getSession(activeSession.id);
            emitChatSession(activeSession);
          }

          resolve(confirmed);
        };

        const onResponse = ({ confirmId: responseId, confirmed }) => {
          if (responseId === confirmId) {
            finish(Boolean(confirmed));
          }
        };

        chatSessionManager.appendMessage(activeSession.id, {
          role: 'confirm',
          confirmId,
          command,
          reason,
        });
        activeSession = chatSessionManager.getSession(activeSession.id);
        emitChatSession(activeSession);
        socket.emit('agent:confirm_request', {
          sessionId: activeSession.id,
          confirmId,
          command,
          reason,
          timeout: 60000,
        });

        timer = setTimeout(() => finish(false, { timeout: true }), 60000);
        activeChatRun.cancelConfirm = () => finish(false, { cancelled: true });
        socket.on('agent:confirm_response', onResponse);
      });

      const result = await agentCore.chat(prompt, (event) => {
        if (event.type === 'tool_call') {
          chatSessionManager.appendMessage(activeSession.id, {
            role: 'tool',
            tool: event.tool,
            args: event.args,
          });
          activeSession = chatSessionManager.getSession(activeSession.id);
          emitChatSession(activeSession);
          socket.emit('chat:tool_call', {
            sessionId: activeSession.id,
            tool: event.tool,
            args: event.args,
          });
        }
      }, onConfirm, {
        history: chatSessionManager.toModelHistory(activeSession),
        signal: runController.signal,
      });

      chatSessionManager.appendMessage(activeSession.id, {
        role: 'assistant',
        content: result.reply,
      });
      if (result.usage?.total_tokens) {
        chatSessionManager.addUsage(activeSession.id, result.usage);
      }
      activeSession = chatSessionManager.getSession(activeSession.id);
      emitChatSession(activeSession);
      socket.emit('chat:reply', {
        sessionId: activeSession.id,
        text: result.reply,
        done: true,
        interrupted: Boolean(result.interrupted || chatRun.interrupted),
      });
    } catch (err) {
      console.error('[Chat] Agent failed:', err.message);
      const errorReply = `Agent failed: ${err.message}`;
      chatSessionManager.appendMessage(activeSession.id, {
        role: 'assistant',
        content: errorReply,
      });
      activeSession = chatSessionManager.getSession(activeSession.id);
      emitChatSession(activeSession);
      socket.emit('chat:reply', { sessionId: activeSession.id, text: errorReply, done: true });
    } finally {
      if (activeChatRun === chatRun) {
        activeChatRun = null;
      }
    }
  });

  socket.on('disconnect', () => {
    try {
      stopActiveChatRun();
    } catch (_) {
      // Best-effort cleanup; the process/process controller may already be gone.
    }
    activeChatRun = null;
  });
};
