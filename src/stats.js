// Focus streak, today's numbers, and the last week as bars.
const $ = (id) => document.getElementById(id);
const CHOICES = {
  dailyGoal: [25, 50, 75, 100, 150, 200, 300],
  focusMinutes: [15, 20, 25, 30, 45, 60, 90],
  breakMinutes: [3, 5, 10, 15, 20],
};
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${Math.round(m % 60)}m` : `${Math.round(m)}m`);

function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Days in a row that met the goal. Today counts once you've met it; until
// then the streak runs up to yesterday, so it doesn't reset every morning.
function streak(stats, goal) {
  const d = new Date();
  if ((stats[dayKey(d)]?.focus || 0) < goal) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((stats[dayKey(d)]?.focus || 0) >= goal) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

async function render() {
  const { stats, goal, today, options } = await desk.getStats();
  $('streak').textContent = streak(stats, goal);
  $('today').textContent = mins(stats[today]?.focus || 0);
  $('doom').textContent = mins(stats[today]?.doom || 0);

  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    week.push({ key: dayKey(d), label: d.toLocaleDateString(undefined, { weekday: 'short' }), ...{ focus: 0, doom: 0, ...stats[dayKey(d)] } });
  }
  const top = Math.max(goal * 1.25, ...week.map((w) => w.focus + w.doom), 1);
  const px = (m) => `${(m / top) * 100}%`;
  $('bars').replaceChildren(
    ...week.map((w) => {
      const bar = document.createElement('div');
      bar.className = 'bar';
      bar.title = `${w.label}: ${mins(w.focus)} focus, ${mins(w.doom)} scrolling`;
      const d = document.createElement('i');
      d.className = 'd';
      d.style.height = px(w.doom);
      const f = document.createElement('i');
      f.className = 'f';
      f.style.height = px(w.focus);
      bar.append(d, f);
      return bar;
    }),
    Object.assign(document.createElement('div'), { className: 'goal', style: `bottom:${px(goal)}` })
  );
  $('days').replaceChildren(
    ...week.map((w) => Object.assign(document.createElement('span'), { textContent: w.label, className: w.key === today ? 'today' : '' }))
  );
  for (const [key, list] of Object.entries(CHOICES)) {
    const sel = $(key);
    if (document.activeElement === sel) continue;
    const current = options[key];
    const values = list.includes(current) ? list : [...list, current].sort((a, b) => a - b);
    sel.replaceChildren(...values.map((v) => Object.assign(document.createElement('option'), { value: v, textContent: mins(v), selected: v === current })));
  }
}

for (const key of Object.keys(CHOICES)) $(key).addEventListener('change', (e) => desk.set(key, Number(e.target.value)));
$('done').onclick = () => desk.close();
desk.onSettings(render);
desk.onFocus(render);
render();
setInterval(render, 30000);
