// Every event is reduced to {time: 'YYYY-MM-DDTHH:MM' in local wall-clock time, kind}.
(function (root) {
  const pad = (n) => String(n).padStart(2, '0');

  function wallClock(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  const isHousekeeping = (text) => /^\/[\w:-]+$/.test(text.trim());

  function parseClaudeCodeHistory(text) {
    const events = [];
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      let entry;
      try { entry = JSON.parse(line); } catch { continue; }
      if (typeof entry.timestamp !== 'number' || typeof entry.display !== 'string') continue;
      if (isHousekeeping(entry.display)) continue;
      events.push({time: wallClock(new Date(entry.timestamp)), kind: 'prompt'});
    }
    return events;
  }

  function isClaudeAiExport(data) {
    return Array.isArray(data) && data.some((c) => c && Array.isArray(c.chat_messages));
  }

  function parseClaudeAiConversations(data) {
    const events = [];
    for (const conversation of data) {
      for (const message of conversation.chat_messages ?? []) {
        if (message.sender !== 'human' || !message.created_at) continue;
        const date = new Date(message.created_at);
        if (!isNaN(date)) events.push({time: wallClock(date), kind: 'prompt'});
      }
    }
    return events;
  }

  // Git's %aI already carries the author's own offset, so the written wall-clock time is kept as is.
  function parseCommitsCsv(text) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    const header = lines[0]?.split(',') ?? [];
    const timeCol = header.indexOf('time');
    if (timeCol < 0) return [];
    const events = [];
    for (const line of lines.slice(1)) {
      const time = line.split(',')[timeCol] ?? '';
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(time)) events.push({time: time.slice(0, 16), kind: 'commit'});
    }
    return events;
  }

  async function parseFile(name, getText, openZip) {
    if (/\.zip$/i.test(name)) {
      const zip = await openZip();
      const entry = Object.values(zip.files).find((f) => /(^|\/)conversations\.json$/.test(f.name));
      if (!entry) throw new Error('No conversations.json in this zip.');
      const data = JSON.parse(await entry.async('string'));
      return {source: 'claude.ai', events: parseClaudeAiConversations(data)};
    }
    const text = await getText();
    if (/\.csv$/i.test(name)) return {source: 'git', events: parseCommitsCsv(text)};
    if (/\.json$/i.test(name)) {
      let data = null;
      try { data = JSON.parse(text); } catch { }
      if (isClaudeAiExport(data)) return {source: 'claude.ai', events: parseClaudeAiConversations(data)};
    }
    const events = parseClaudeCodeHistory(text);
    if (events.length) return {source: 'Claude Code', events};
    throw new Error('Not a file this page knows how to read.');
  }

  root.ActivityParse = {wallClock, parseClaudeCodeHistory, parseClaudeAiConversations, isClaudeAiExport, parseCommitsCsv, parseFile};
})(window);
