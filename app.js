/* web/app.js */
'use strict';

/** ====== CONFIG ====== */
const DISEASES = {
  orvi: { label: 'ОРВИ/Грипп', suffix: 'ili' },     // ВАЖНО: orvi -> ili (как у твоих файлов)
  gi: { label: 'Кишечные инфекции', suffix: 'gi' },
  asthma: { label: 'Астма/Бронхит', suffix: 'asthma' },
};

const PATHS = (suffix) => ({
  cityFact: `data/city_fact_${suffix}.json`,
  rank: `data/rank_2026_${suffix}.json`,
  delta: `data/delta_2026_vs_2025_${suffix}.json`,
});

let chartInstance = null;

/** ====== HELPERS ====== */
const $ = (id) => document.getElementById(id);

function toNumber(x) {
  if (x === null || x === undefined) return NaN;
  if (typeof x === 'number') return x;
  // "1 234,56" -> 1234.56
  const s = String(x).trim().replace(/\s+/g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

// Находит в объекте числовое поле: сначала по списку, потом любое число
function pickNumericField(obj, preferredKeys = []) {
  for (const k of preferredKeys) {
    if (k in obj) {
      const n = toNumber(obj[k]);
      if (Number.isFinite(n)) return { key: k, value: n };
    }
  }
  for (const [k, v] of Object.entries(obj)) {
    if (k === 'district_name' || k === 'район' || k === 'name') continue;
    const n = toNumber(v);
    if (Number.isFinite(n)) return { key: k, value: n };
  }
  return { key: null, value: NaN };
}

function pickDistrictName(obj) {
  return obj.district_name ?? obj.район ?? obj.name ?? obj.district ?? '—';
}

function ymLabel(y, m) {
  const mm = String(m).padStart(2, '0');
  return `${y}-${mm}`;
}

async function loadJSON(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
  return r.json();
}

function formatInt(n) {
  return Number(n).toLocaleString('ru-RU');
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/** ====== RENDER: CHART ====== */
function renderChart(cityFactRows, diseaseLabel) {
  // Ожидаем массив объектов: {year, month, fact} (у тебя pred нет)
  const rows = [...cityFactRows].sort((a, b) => (a.year - b.year) || (a.month - b.month));

  const labels = rows.map(r => ymLabel(r.year, r.month));

  // ВАЖНО:
  // - факт показываем до 2025 включительно
  // - 2026 считаем прогнозом и рисуем отдельной линией
  const fact = rows.map(r => {
    const v = (r.fact ?? r.cases ?? r.value ?? r.total ?? r.sum);
    const n = toNumber(v);
    return (r.year <= 2025 && Number.isFinite(n)) ? n : null;
  });

  const pred = rows.map(r => {
    const v = (r.fact ?? r.cases ?? r.value ?? r.total ?? r.sum);
    const n = toNumber(v);
    return (r.year === 2026 && Number.isFinite(n)) ? n : null;
  });

  const hasPred = pred.some(v => v !== null);

  const canvas = $('chart');
  if (!canvas) return;

  // подстраховка от "нулевой" высоты
  canvas.style.width = '100%';
  canvas.style.height = '100%';

  const ctx = canvas.getContext('2d');

  if (chartInstance) chartInstance.destroy();

  chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Факт',
          data: fact,
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.25,
        },
        ...(hasPred ? [{
          label: 'Прогноз 2026',
          data: pred,
          borderWidth: 2,
          borderDash: [6, 6],
          pointRadius: 0,
          tension: 0.25,
        }] : []),
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { display: false },
        title: { display: false },
        tooltip: { enabled: true },
      },
      scales: {
        x: {
          ticks: { maxTicksLimit: 10 },
          grid: { display: true },
        },
        y: {
          beginAtZero: false,
          grid: { display: true },
        },
      },
    },
  });

  $('subtitle').textContent = diseaseLabel;
}

/** ====== RENDER: TOP-5 ====== */
function renderRanking(rankRows) {
  const box = $('ranking');

  const rows = (rankRows ?? []).slice(0, 5).map((r, idx) => {
    const name = pickDistrictName(r);

    const { value } = pickNumericField(r, [
      'cases_2026', 'pred_2026', 'sum_2026', 'value', 'cases',
      'ili_2026', 'gi_2026', 'asthma_2026',
      'случаи', 'случаи_2026', 'случаи_ОРВИ', 'случаи_Кишечные', 'случаи_Астма',
    ]);

    const val = Number.isFinite(value) ? Math.round(value) : 0;
    return { n: idx + 1, name, val };
  });

  box.innerHTML = `
    <div class="table-wrap">
      <table class="rank-table">
        <thead>
          <tr>
            <th style="width:52px">№</th>
            <th>Район</th>
            <th style="width:110px; text-align:right">2026</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td><span class="rank-badge">${r.n}</span></td>
              <td>${escapeHtml(r.name)}</td>
              <td style="text-align:right">${formatInt(r.val)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
      <p class="muted small" style="margin-top:10px">
        Рейтинг считается по сумме прогнозных случаев за 2026 год.
      </p>
    </div>
  `;
}

/** ====== RENDER: DELTA TABLE ====== */
function renderGrowth(deltaRows) {
  const tbody = $('growth').querySelector('tbody');
  tbody.innerHTML = '';

  const rows = (deltaRows ?? []).map(r => {
    const name = pickDistrictName(r);

    const v2025 = pickNumericField(r, ['ili_2025', 'gi_2025', 'asthma_2025', 'y2025', 'fact_2025', 'cases_2025', '2025']).value;
    const v2026 = pickNumericField(r, ['ili_2026', 'gi_2026', 'asthma_2026', 'y2026', 'pred_2026', 'cases_2026', '2026']).value;

    let pct = pickNumericField(r, ['рост_процентов', 'growth_percent', 'pct', 'percent', 'pct_change']).value;

    const a = toNumber(v2025);
    const b = toNumber(v2026);

    if (!Number.isFinite(pct)) {
      if (Number.isFinite(a) && Number.isFinite(b) && a !== 0) {
        pct = ((b - a) / a) * 100;
      } else {
        pct = NaN;
      }
    }

    return { name, v2025: a, v2026: b, pct };
  });

  rows.sort((x, y) => (toNumber(y.pct) - toNumber(x.pct)));

  for (const r of rows) {
    const pctText = Number.isFinite(r.pct) ? `${r.pct.toFixed(2)}%` : '—';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(r.name)}</td>
      <td>${Number.isFinite(r.v2025) ? formatInt(Math.round(r.v2025)) : '—'}</td>
      <td>${Number.isFinite(r.v2026) ? formatInt(Math.round(r.v2026)) : '—'}</td>
      <td>${pctText}</td>
    `;
    tbody.appendChild(tr);
  }
}

/** ====== RENDER: DECISIONS ====== */
function renderDecisions(rankRows, deltaRows, diseaseLabel) {
  const box = $('decisions');

  const top = (rankRows ?? []).slice(0, 3).map(r => pickDistrictName(r));

  const growthSorted = (deltaRows ?? [])
    .map(r => {
      const name = pickDistrictName(r);
      const pct = pickNumericField(r, ['рост_процентов', 'growth_percent', 'pct', 'percent', 'pct_change']).value;
      return { name, pct };
    })
    .filter(x => Number.isFinite(toNumber(x.pct)))
    .sort((a, b) => toNumber(b.pct) - toNumber(a.pct))
    .slice(0, 3);

  const html = `
    <div class="decision">
      <h3>1) Приоритет профилактики и ресурсов</h3>
      <p class="muted">
        По заболеванию <b>${escapeHtml(diseaseLabel)}</b> рекомендуем усилить работу в районах-лидерах по прогнозу:
        <b>${top.length ? top.map(escapeHtml).join(', ') : '—'}</b>.
      </p>
    </div>

    <div class="decision">
      <h3>2) Реакция на рост (2026 vs 2025)</h3>
      <p class="muted">
        Районы с максимальным ожидаемым ростом:
        <b>${growthSorted.length ? growthSorted.map(x => `${escapeHtml(x.name)} (${toNumber(x.pct).toFixed(2)}%)`).join(', ') : '—'}</b>.
        Для них — усиление информирования, раннего выявления и маршрутизации пациентов.
      </p>
    </div>

    <div class="decision">
      <h3>3) Точечные меры</h3>
      <ul class="muted">
        <li>Планирование нагрузки поликлиник и бригад в «пиковые» месяцы по графику.</li>
        <li>Проверка причин роста: сезонность, плотность населения, экология/вода (если есть такие факторы).</li>
        <li>Мониторинг: ежемесячное обновление данных и пересчёт рейтинга/роста.</li>
      </ul>
    </div>
  `;

  box.innerHTML = html;
}

/** ====== MAIN ====== */
async function refresh() {
  const diseaseKey = $('disease').value;
  const meta = DISEASES[diseaseKey] ?? DISEASES.orvi;
  const { suffix, label } = meta;
  const urls = PATHS(suffix);

  try {
    const [cityFact, rank, delta] = await Promise.all([
      loadJSON(urls.cityFact),
      loadJSON(urls.rank),
      loadJSON(urls.delta),
    ]);

    renderChart(cityFact, label);
    renderRanking(rank);
    renderGrowth(delta);
    renderDecisions(rank, delta, label);
  } catch (e) {
    console.error(e);
    $('ranking').innerHTML = `<p class="muted">Ошибка загрузки данных: ${escapeHtml(e.message)}</p>`;
    $('growth').querySelector('tbody').innerHTML = `<tr><td colspan="4">Ошибка загрузки данных: ${escapeHtml(e.message)}</td></tr>`;
    $('decisions').innerHTML = `<p class="muted">Ошибка загрузки данных: ${escapeHtml(e.message)}</p>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  $('reload').addEventListener('click', refresh);
  $('disease').addEventListener('change', refresh);

  // подстраховка: пусть canvas растягивается по контейнеру
  const canvas = $('chart');
  if (canvas) {
    canvas.style.width = '100%';
    canvas.style.height = '100%';
  }

  refresh();
});