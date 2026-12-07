(function (root) {
  const parse = (t) => new Date(t + ':00Z');
  const dayKey = d3.utcFormat('%Y-%m-%d');
  const SESSION_GAP_MIN = 30;

  function streaks(days) {
    if (!days.length) return {longest: 0, current: 0};
    const dates = days.map((d) => parse(d + 'T00:00'));
    let longest = 1, run = 1;
    for (let i = 1; i < dates.length; i++) {
      run = d3.utcDay.count(dates[i - 1], dates[i]) === 1 ? run + 1 : 1;
      longest = Math.max(longest, run);
    }
    let current = 1;
    for (let i = dates.length - 1; i > 0 && d3.utcDay.count(dates[i - 1], dates[i]) === 1; i--) current++;
    return {longest, current};
  }

  function sessions(times) {
    const out = [];
    let start = times[0], prev = times[0], count = 1;
    for (const t of times.slice(1)) {
      if ((t - prev) / 6e4 > SESSION_GAP_MIN) {
        out.push({minutes: (prev - start) / 6e4, count});
        start = t; count = 0;
      }
      count++; prev = t;
    }
    out.push({minutes: (prev - start) / 6e4, count});
    return out;
  }

  const minuteOfDay = (t) => t.getUTCHours() * 60 + t.getUTCMinutes();
  const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;

  function rhythm(times) {
    const share = (test) => times.filter((t) => test(t.getUTCHours())).length / times.length;
    const night = share((h) => h >= 22 || h < 5), early = share((h) => h >= 5 && h < 9);
    const weekend = times.filter((t) => t.getUTCDay() === 0 || t.getUTCDay() === 6).length / times.length;
    let label;
    if (night >= 0.15) label = 'Night owl';
    else if (early >= 0.15) label = 'Early bird';
    else if (night < 0.02 && weekend < 0.05) label = 'Strictly office hours';
    else label = 'Daytime regular';
    return {label, night, early, weekend};
  }

  function compute(events, {precise}) {
    const prompts = events.filter((e) => e.kind === 'prompt');
    const basis = prompts.length ? prompts : events;
    const times = basis.map((e) => parse(e.time)).sort(d3.ascending);
    const perDay = d3.rollup(basis, (v) => v.length, (e) => e.time.slice(0, 10));
    const days = [...perDay.keys()].sort();
    const spanDays = d3.utcDay.count(parse(days[0] + 'T00:00'), parse(days.at(-1) + 'T00:00')) + 1;
    const byDay = d3.group(times, dayKey);
    const firsts = days.map((d) => minuteOfDay(byDay.get(d)[0]));
    const lasts = days.map((d) => minuteOfDay(byDay.get(d).at(-1)));
    const s = precise ? sessions(times) : null;
    const months = d3.rollups(events, (v) => ({
      prompts: v.filter((e) => e.kind === 'prompt').length,
      commits: v.filter((e) => e.kind === 'commit').length,
    }), (e) => e.time.slice(0, 7)).sort(([a], [b]) => d3.ascending(a, b));
    const weekdayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const weekdays = weekdayNames.map((name, i) => ({name, count: times.filter((t) => (t.getUTCDay() + 6) % 7 === i).length}));

    return {
      basisLabel: prompts.length ? 'prompts' : 'events',
      streaks: streaks(days),
      activeDays: days.length,
      spanDays,
      perActiveDay: {mean: basis.length / days.length, median: d3.median(perDay.values())},
      sessions: s && {count: s.length, medianMinutes: d3.median(s, (x) => x.minutes), medianCount: d3.median(s, (x) => x.count), longestMinutes: d3.max(s, (x) => x.minutes)},
      typicalDay: {first: clock(d3.median(firsts)), last: clock(d3.median(lasts))},
      rhythm: rhythm(times),
      months,
      weekdays,
    };
  }

  root.ActivityStats = {compute, SESSION_GAP_MIN};
})(window);
