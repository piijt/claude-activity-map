// Keeps the loaded map for this browser tab, so moving between pages doesn't lose it.
(function (root) {
  const KEY = 'activity-sources';
  const VIEW_KEY = 'activity-view';
  const SHARED = 'shared link';
  const split = (text, kind) => (text ? text.split(',').map((time) => ({time, kind})) : []);
  const timesOf = (events, kind) => events.filter((e) => e.kind === kind).map((e) => e.time).join(',');

  function save(sources) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify([...sources].map(([name, s]) => ({
        name,
        source: s.source,
        prompts: timesOf(s.events, 'prompt'),
        commits: timesOf(s.events, 'commit'),
      }))));
      return true;
    } catch {
      return false;
    }
  }

  function load() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
      return new Map(saved.map((s) => [s.name, {source: s.source, events: [...split(s.prompts, 'prompt'), ...split(s.commits, 'commit')]}]));
    } catch {
      return new Map();
    }
  }

  function saveView(view) {
    try { sessionStorage.setItem(VIEW_KEY, view); } catch { }
  }

  function loadView() {
    try { return sessionStorage.getItem(VIEW_KEY); } catch { return null; }
  }

  root.ActivitySession = {save, load, saveView, loadView, SHARED};
})(window);
