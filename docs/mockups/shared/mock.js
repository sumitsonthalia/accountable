// Sample data and small SVG chart helpers shared by the three mockups.
// The figures agree with each other: the funnel's Won value is the 12 months of revenue,
// the board's totals are the columns' totals, and so on.

window.MOCK = (() => {
  const stages = [
    { key: 'new', name: 'New', fill: '#118AB2', ink: '#0B6A8A', tint: '#DBEDF3', on: '#FFFFFF', prob: 10 },
    { key: 'qualified', name: 'Qualified', fill: '#FFC145', ink: '#8A5A00', tint: '#FFF6E3', on: '#073B4C', prob: 25 },
    { key: 'proposal', name: 'Proposal', fill: '#F78C6B', ink: '#B4471F', tint: '#FEEEE9', on: '#073B4C', prob: 50 },
    { key: 'negotiation', name: 'Negotiation', fill: '#073B4C', ink: '#073B4C', tint: '#DAE2E4', on: '#FFFFFF', prob: 75 },
    { key: 'won', name: 'Won', fill: '#06D6A0', ink: '#057A5B', tint: '#DAF9F1', on: '#073B4C', prob: 100 },
    { key: 'lost', name: 'Lost', fill: '#8FA3A9', ink: '#4E6872', tint: '#EEF1F2', on: '#073B4C', prob: 0 },
  ];

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const revenue = [98400, 104200, 87600, 121300, 116800, 132500, 109900, 141200, 128700, 156300, 112900, 86400];
  const forecast = { labels: ['Jan', 'Feb', 'Mar'], values: [171200, 148900, 96300] };
  const won = [8, 9, 7, 10, 9, 11, 9, 11, 10, 12, 9, 5];
  const lost = [4, 5, 3, 4, 5, 4, 3, 5, 4, 6, 4, 3];

  const kpis = {
    open: { value: 1240000, deals: 84 },
    expected: { value: 465675 },
    wonMonth: { value: 86400, deals: 5, lastMonth: 112900 },
    winRate: { pct: 69, won: 110, lost: 50 },
    late: 8,
  };

  const funnel = [
    { stage: 'new', value: 4120000, deals: 250 },
    { stage: 'qualified', value: 3380000, deals: 196, conv: 82 },
    { stage: 'proposal', value: 2710000, deals: 168, conv: 80 },
    { stage: 'negotiation', value: 2180000, deals: 142, conv: 80 },
    { stage: 'won', value: 1396200, deals: 110, conv: 64 },
  ];

  const columns = {
    new: { deals: 28, value: 318000, expected: 31800 },
    qualified: { deals: 24, value: 356000, expected: 89000 },
    proposal: { deals: 19, value: 318500, expected: 159250 },
    negotiation: { deals: 13, value: 247500, expected: 185625 },
    won: { deals: 6, value: 104600, expected: 104600 },
    lost: { deals: 3, value: 41200, expected: 0 },
  };

  const c = (name, org, value, prob, close, who, late = false) => ({ name, org, value, prob, close, who, late });
  const cards = {
    new: [
      c('Guest Wi-Fi upgrade', 'Saltmarsh Hotels', 22000, 10, '31 Jan', 'RB'),
      c('Warehouse audit', 'Copperline Freight', 14000, 10, '28 Feb', 'TK'),
      c('Analytics onboarding', 'Verity Analytics', 6800, 10, '20 Feb', 'JS'),
      c('Staff training programme', 'Pinecrest Academy', 9500, 10, '15 Mar', 'AL'),
      c('Quality system review', 'Oakridge Manufacturing', 31000, 10, '31 Mar', 'MH'),
    ],
    qualified: [
      c('Route planning pilot', 'Halvorsen Logistics', 18500, 25, '30 Nov', 'DW', true),
      c('Patient portal design', 'Brightwater Clinics', 38000, 25, '15 Jan', 'EC'),
      c('Cloud cost review', 'Kestrel Software', 8400, 25, '22 Jan', 'PR'),
      c('Supplier portal', 'Fieldstone Foods', 26000, 40, '28 Jan', 'MO'),
      c('Loyalty app discovery', 'Marlow & Finch Retail', 12000, 25, '10 Feb', 'SF'),
    ],
    proposal: [
      c('Spring refurbishment', 'Saltmarsh Hotels', 27500, 50, '2 Dec', 'RB', true),
      c('Security review retainer', 'Kestrel Software', 42000, 50, '18 Dec', 'PR'),
      c('Practice rollout', 'Lumen Dental Group', 33000, 50, '12 Jan', 'NK'),
      c('Cold-chain monitoring', 'Fieldstone Foods', 19800, 50, '20 Jan', 'MO'),
      c('Campus network refresh', 'Pinecrest Academy', 24000, 50, '31 Jan', 'AL'),
    ],
    negotiation: [
      c('Annual support renewal', 'Halvorsen Logistics', 48000, 75, '28 Nov', 'DW', true),
      c('Member portal support', 'Tidewater Credit Union', 56000, 75, '19 Dec', 'GH'),
      c('Clinic scheduling', 'Brightwater Clinics', 29500, 75, '22 Dec', 'EC'),
      c('Data warehouse build', 'Verity Analytics', 64000, 60, '15 Jan', 'JS'),
    ],
    won: [
      c('Line 3 maintenance contract', 'Oakridge Manufacturing', 36000, 100, '5 Dec', 'MH'),
      c('Front desk training', 'Saltmarsh Hotels', 7200, 100, '2 Dec', 'RB'),
      c('Hygienist scheduling', 'Lumen Dental Group', 14800, 100, '26 Nov', 'NK'),
      c('Freight tracking dashboard', 'Copperline Freight', 21400, 100, '19 Nov', 'TK'),
    ],
    lost: [
      c('Store fit-out phase 2', 'Marlow & Finch Retail', 28000, 0, '2 Dec', 'SF'),
      c('Board reporting pack', 'Tidewater Credit Union', 6400, 0, '18 Nov', 'GH'),
    ],
  };

  const followUps = [
    { text: 'Chase the signed order form', on: 'Spring refurbishment', org: 'Saltmarsh Hotels', date: '27 Nov', overdue: 8 },
    { text: 'Send revised proposal to Priya', on: 'Security review retainer', org: 'Kestrel Software', date: '1 Dec', overdue: 4 },
    { text: 'Call Tomasz about the pilot scope', on: 'Tomasz Kowal', org: 'Copperline Freight', date: '3 Dec', overdue: 2 },
    { text: 'Demo for the clinic managers', on: 'Clinic scheduling', org: 'Brightwater Clinics', date: 'Mon 7 Dec', due: 'In 2 days' },
    { text: 'Check in after the trial', on: 'Jamie Soto', org: 'Verity Analytics', date: 'Tue 8 Dec', due: 'In 3 days' },
    { text: 'Renewal pricing call', on: 'Member portal support', org: 'Tidewater Credit Union', date: 'Wed 9 Dec', due: 'In 4 days' },
    { text: 'Send two case studies', on: 'Campus network refresh', org: 'Pinecrest Academy', date: 'Fri 11 Dec', due: 'In 6 days' },
  ];

  const activity = [
    { kind: 'stage', from: 'Negotiation', to: 'Won', on: 'Line 3 maintenance contract', org: 'Oakridge Manufacturing', when: 'Today, 10:42' },
    { kind: 'call', text: 'Talked through renewal terms. Wants a two-year option.', on: 'Dana Whitfield', org: 'Halvorsen Logistics', when: 'Today, 9:15' },
    { kind: 'email', text: 'Sent the revised quote with onboarding included.', on: 'Practice rollout', org: 'Lumen Dental Group', when: 'Yesterday, 16:30' },
    { kind: 'stage', from: 'Proposal', to: 'Negotiation', on: 'Member portal support', org: 'Tidewater Credit Union', when: 'Yesterday, 14:05' },
    { kind: 'note', text: 'Budget approved for Q1. Decision after the board meets.', on: 'Marcus Okafor', org: 'Fieldstone Foods', when: 'Yesterday, 11:20' },
    { kind: 'stage', from: 'Qualified', to: 'Proposal', on: 'Security review retainer', org: 'Kestrel Software', when: '3 Dec, 15:10' },
    { kind: 'call', text: 'Still waiting on the signed order form.', on: 'Spring refurbishment', org: 'Saltmarsh Hotels', when: '3 Dec, 10:00' },
    { kind: 'stage', from: 'Negotiation', to: 'Lost', on: 'Store fit-out phase 2', org: 'Marlow & Finch Retail', when: '2 Dec, 17:45' },
    { kind: 'email', text: 'Asked for references from two software clients.', on: 'Priya Raman', org: 'Kestrel Software', when: '2 Dec, 9:30' },
    { kind: 'note', text: 'Trial going well, 14 active users.', on: 'Data warehouse build', org: 'Verity Analytics', when: '1 Dec, 13:15' },
  ];

  const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const short = (n) => (n >= 1e6 ? '$' + (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'M' : n >= 1000 ? '$' + Math.round(n / 1000) + 'k' : '$' + n);
  const stage = (key) => stages.find((s) => s.key === key);

  // Smooth path through points (monotone-ish Catmull-Rom).
  function smooth(pts) {
    if (pts.length < 2) return '';
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
      const t = 0.18;
      const c1 = [p1[0] + (p2[0] - p0[0]) * t, p1[1] + (p2[1] - p0[1]) * t];
      const c2 = [p2[0] - (p3[0] - p1[0]) * t, p2[1] - (p3[1] - p1[1]) * t];
      d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }

  // Revenue line chart with an optional dashed forecast and soft area fill.
  function lineChart(o) {
    const { w, h, color = '#06D6A0', line = '#057A5B', forecastColor = '#118AB2', grid = '#E1E8EA', axis = '#4E6872',
      max = 200000, ticks = [0, 50000, 100000, 150000, 200000], showForecast = true, area = true, pad = { l: 52, r: 16, t: 16, b: 30 },
      highlight = 9, id = 'g' } = o;
    const labels = showForecast ? months.concat(forecast.labels) : months;
    const n = labels.length;
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const x = (i) => pad.l + (iw * i) / (n - 1);
    const y = (v) => pad.t + ih - (ih * v) / max;
    const pts = revenue.map((v, i) => [x(i), y(v)]);
    const fpts = [pts[pts.length - 1]].concat(forecast.values.map((v, i) => [x(12 + i), y(v)]));
    let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Revenue won by month">`;
    s += `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
    ticks.forEach((t) => {
      s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="${grid}" stroke-width="1"/>`;
      s += `<text x="${pad.l - 10}" y="${y(t) + 4}" text-anchor="end" class="ax">${t ? short(t) : '$0'}</text>`;
    });
    labels.forEach((l, i) => { s += `<text x="${x(i)}" y="${h - 8}" text-anchor="middle" class="ax">${l}</text>`; });
    if (showForecast) s += `<rect x="${x(11.5)}" y="${pad.t}" width="${x(14) - x(11.5) + 8}" height="${ih}" fill="${forecastColor}" opacity=".05" rx="6"/>`;
    const d = smooth(pts);
    if (area) s += `<path d="${d} L${x(11)},${y(0)} L${x(0)},${y(0)} Z" fill="url(#${id})"/>`;
    s += `<path d="${d}" fill="none" stroke="${line}" stroke-width="2.5" stroke-linecap="round"/>`;
    if (showForecast) s += `<path d="${smooth(fpts)}" fill="none" stroke="${forecastColor}" stroke-width="2.5" stroke-dasharray="5 6" stroke-linecap="round"/>`;
    if (highlight != null) {
      const [hx, hy] = pts[highlight];
      s += `<line x1="${hx}" x2="${hx}" y1="${hy}" y2="${y(0)}" stroke="${line}" stroke-width="1" stroke-dasharray="2 3" opacity=".6"/>`;
      s += `<circle cx="${hx}" cy="${hy}" r="5.5" fill="#fff" stroke="${line}" stroke-width="2.5"/>`;
      const tw = 118, tx = Math.min(hx - tw / 2, w - pad.r - tw);
      s += `<g transform="translate(${tx},${hy - 56})"><rect width="${tw}" height="42" rx="8" fill="#073B4C"/>`;
      s += `<text x="12" y="17" class="tt1">${labels[highlight]} 2026</text><text x="12" y="33" class="tt2">${usd(revenue[highlight])} won</text></g>`;
    }
    pts.forEach(([px, py], i) => { if (i !== highlight) s += `<circle cx="${px}" cy="${py}" r="3" fill="${line}"/>`; });
    return s + '</svg>';
  }

  // Grouped bars: deals won and lost per month.
  function barChart(o) {
    const { w, h, wonColor = '#06D6A0', lostColor = '#8FA3A9', grid = '#E1E8EA', max = 14, ticks = [0, 4, 8, 12], pad = { l: 30, r: 8, t: 12, b: 28 }, bw = 10, gap = 3, radius = 3 } = o;
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b, step = iw / 12;
    const y = (v) => pad.t + ih - (ih * v) / max;
    let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" role="img" aria-label="Deals won and lost by month">`;
    ticks.forEach((t) => {
      s += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y(t)}" y2="${y(t)}" stroke="${grid}"/>`;
      s += `<text x="${pad.l - 8}" y="${y(t) + 4}" text-anchor="end" class="ax">${t}</text>`;
    });
    months.forEach((m, i) => {
      const cx = pad.l + step * i + step / 2;
      s += `<rect x="${cx - bw - gap / 2}" y="${y(won[i])}" width="${bw}" height="${y(0) - y(won[i])}" rx="${radius}" fill="${wonColor}"/>`;
      s += `<rect x="${cx + gap / 2}" y="${y(lost[i])}" width="${bw}" height="${y(0) - y(lost[i])}" rx="${radius}" fill="${lostColor}"/>`;
      s += `<text x="${cx}" y="${h - 8}" text-anchor="middle" class="ax">${m}</text>`;
    });
    return s + '</svg>';
  }

  // Tiny sparkline for headline figures.
  function spark(values, { w = 120, h = 36, color = '#057A5B' } = {}) {
    const mx = Math.max(...values), mn = Math.min(...values);
    const pts = values.map((v, i) => [2 + ((w - 4) * i) / (values.length - 1), 3 + (h - 6) * (1 - (v - mn) / (mx - mn || 1))]);
    return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${smooth(pts)}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="3" fill="${color}"/></svg>`;
  }

  return { stages, stage, months, revenue, forecast, won, lost, kpis, funnel, columns, cards, followUps, activity, usd, short, lineChart, barChart, spark };
})();
