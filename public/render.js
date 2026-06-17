import {
  state, loadAll, getZones, getZoneById, addZone, updateZone, deleteZone,
  submitReading, calcSuggestion, setDeviceStatus,
  getGroups, addGroup, updateGroup, deleteGroup, groupBatchControl,
  getAlarms, confirmAlarm, closeAlarm, triggerFaultAlarm,
  getLogs, getSettings, saveSettings, getReadings,
  refreshAlarmCount,
} from './state.js';
import { getSession, canDo, getUsers, addUser, resetPassword, toggleUser, changeRole, deleteUser } from './security.js';
import { fmtTime, exportAll, importAll, exportLogs, exportAlarms, downloadFile } from './storage.js';
import { drawLineChart, drawGroupBar, PALETTE } from './charts.js';
import { seedInitialData } from './seed.js';

// ── 工具函数 ──

function toast(msg, type = 'info') {
  const c = document.getElementById('toast-container');
  if (!c) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  c.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function confirmDialog(msg, onConfirm) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal confirm-modal">
      <div class="modal-header"><h3>确认操作</h3></div>
      <div class="modal-body"><p class="confirm-text">${msg}</p></div>
      <div class="modal-footer">
        <button class="btn btn-outline" id="cd-cancel">取消</button>
        <button class="btn btn-danger" id="cd-ok">确认</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);
  overlay.querySelector('#cd-cancel').onclick = () => overlay.remove();
  overlay.querySelector('#cd-ok').onclick = () => { overlay.remove(); onConfirm(); };
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
}

// 在弹窗中显示详情后确认的简单变种
function promptDialog(title, fields, onSubmit) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';

  const fieldsHtml = fields.map(f => `
    <div class="form-group">
      <label>${f.label}${f.required ? ' <span class="text-danger">*</span>' : ''}</label>
      ${f.type === 'select'
        ? `<select id="pd-${f.key}">${(f.options||[]).map(o => `<option value="${o.value}" ${f.value===o.value?'selected':''}>${o.label}</option>`).join('')}</select>`
        : f.type === 'textarea'
          ? `<textarea id="pd-${f.key}" placeholder="${f.placeholder||''}" rows="3">${f.value||''}</textarea>`
          : `<input type="${f.type||'text'}" id="pd-${f.key}" value="${f.value||''}" placeholder="${f.placeholder||''}" ${f.min!==undefined?`min="${f.min}"`:''}  ${f.max!==undefined?`max="${f.max}"`:''}  step="${f.step||'any'}">`
      }
      ${f.hint ? `<div class="form-hint">${f.hint}</div>` : ''}
    </div>
  `).join('');

  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3>${title}</h3>
        <button class="modal-close" id="pd-close">${svgX()}</button>
      </div>
      <div class="modal-body">${fieldsHtml}<div id="pd-err" class="form-error"></div></div>
      <div class="modal-footer">
        <button class="btn btn-outline" id="pd-cancel">取消</button>
        <button class="btn btn-primary" id="pd-ok">保存</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector('#pd-close').onclick = close;
  overlay.querySelector('#pd-cancel').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };

  overlay.querySelector('#pd-ok').onclick = async () => {
    const data = {};
    let err = '';
    for (const f of fields) {
      const el = overlay.querySelector(`#pd-${f.key}`);
      let val = el ? el.value.trim() : '';
      if (f.type === 'number') val = val === '' ? '' : parseFloat(val);
      if (f.required && (val === '' || val == null || (typeof val === 'number' && isNaN(val)))) {
        err = `请填写「${f.label}」`;
        break;
      }
      data[f.key] = val;
    }
    if (err) { overlay.querySelector('#pd-err').textContent = err; return; }
    const btn = overlay.querySelector('#pd-ok');
    btn.disabled = true;
    try {
      await onSubmit(data, close);
    } catch (e) {
      overlay.querySelector('#pd-err').textContent = e.message;
      btn.disabled = false;
    }
  };
}

// ── SVG 图标集 ──

const svgX = () => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2"><line x1="3" y1="3" x2="13" y2="13"/><line x1="13" y1="3" x2="3" y2="13"/></svg>`;
const svgMenu = () => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>`;
const svgZone = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-6 9 6v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;
const svgGroup = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 014-4h4a4 4 0 014 4v2"/><path d="M16 3.13a4 4 0 010 7.75"/><path d="M21 21v-2a4 4 0 00-3-3.87"/></svg>`;
const svgAlarm = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>`;
const svgLog = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`;
const svgUser = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`;
const svgSettings = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`;
const svgChart = () => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`;
const svgSnow = () => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1f9bd4" stroke-width="2"><line x1="12" y1="2" x2="12" y2="22"/><path d="M17 7l-5-5-5 5"/><path d="M17 17l-5 5-5-5"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M7 7l-5 5 5 5"/><path d="M17 7l5 5-5 5"/></svg>`;
const svgPlus = () => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
const svgEdit = () => `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`;
const svgTrash = () => `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>`;
const svgExport = () => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`;
const svgImport = () => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`;
const svgPlay = () => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>`;
const svgRefresh = () => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/></svg>`;
const svgCheck = () => `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`;
const svgThermo = () => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 14.76V3.5a2.5 2.5 0 00-5 0v11.26a4.5 4.5 0 105 0z"/></svg>`;

// ── 类型和状态映射 ──

const ZONE_TYPE_MAP = { cold: '冷藏', freeze: '冷冻', constant: '恒温' };
const DEVICE_STATUS_MAP = { idle: '待机', running: '运行中', fault: '故障', offline: '离线' };
const CONTROL_MODE_MAP = { manual: '手动', auto: '自动' };
const ALARM_TYPE_MAP = {
  temp_exceed: '温度越限',
  humi_abnormal: '湿度异常',
  device_fault: '设备故障',
  read_timeout: '采集超时',
  group_congestion: '分组拥塞',
};
const ALARM_LEVEL_MAP = { critical: '严重', warn: '警告', info: '提示' };
const ALARM_STATUS_MAP = { active: '活跃', confirmed: '已确认', closed: '已关闭', recovered: '已恢复' };
const ROLE_MAP = { admin: '管理员', operator: '操作员', viewer: '查看员' };

function zoneTypeTag(type) {
  if (type === 'cold') return `<span class="tag tag-cold">冷藏</span>`;
  if (type === 'freeze') return `<span class="tag tag-freeze">冷冻</span>`;
  return `<span class="tag tag-neutral">恒温</span>`;
}

function deviceStatusTag(s) {
  const map = {
    idle: 'tag-neutral',
    running: 'tag-success',
    fault: 'tag-danger',
    offline: 'tag-neutral',
  };
  return `<span class="tag ${map[s] || 'tag-neutral'}">${DEVICE_STATUS_MAP[s] || s}</span>`;
}

function alarmLevelTag(l) {
  const map = { critical: 'tag-danger', warn: 'tag-warn', info: 'tag-info' };
  return `<span class="tag ${map[l] || 'tag-neutral'}">${ALARM_LEVEL_MAP[l] || l}</span>`;
}

function alarmStatusTag(s) {
  const map = { active: 'tag-danger', confirmed: 'tag-warn', closed: 'tag-neutral', recovered: 'tag-success' };
  return `<span class="tag ${map[s] || 'tag-neutral'}">${ALARM_STATUS_MAP[s] || s}</span>`;
}

function tempClass(zone) {
  if (zone.currentTemp == null) return 'none';
  const diff = Math.abs(zone.currentTemp - zone.targetTemp);
  if (diff > zone.deviation * 2) return 'alarm';
  if (diff > zone.deviation) return 'warn';
  return 'normal';
}

// ── 仪表盘 ──

function renderDashboard(container) {
  const zones = getZones();
  const alarms = getAlarms();
  const active = alarms.filter(a => a.status === 'active');
  const autoZones = zones.filter(z => z.controlMode === 'auto' && z.enabled);
  const pendingOps = zones.filter(z => {
    const s = calcSuggestion(z);
    return s && (s.action === 'cool' || s.action === 'stop');
  });

  // 近24小时综合温度数据
  const h24ago = Date.now() - 24 * 3600 * 1000;

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">总览仪表盘</h2>
      <div class="page-actions">
        <button class="btn btn-ghost btn-sm" id="dash-refresh">${svgRefresh()} 刷新</button>
      </div>
    </div>

    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-icon blue">${svgZone()}</div>
        <div class="stat-info">
          <div class="value">${zones.filter(z=>z.enabled).length}</div>
          <div class="label">运行中温区</div>
          <div class="sub">共 ${zones.length} 个温区</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon red">${svgAlarm()}</div>
        <div class="stat-info">
          <div class="value">${active.length}</div>
          <div class="label">活跃告警</div>
          <div class="sub">${alarms.filter(a=>a.level==='critical'&&a.status==='active').length} 个严重</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green">${svgChart()}</div>
        <div class="stat-info">
          <div class="value">${autoZones.length}</div>
          <div class="label">自动控制温区</div>
          <div class="sub">${zones.filter(z=>z.deviceStatus==='running').length} 台设备运行中</div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon orange">${svgThermo()}</div>
        <div class="stat-info">
          <div class="value">${pendingOps.length}</div>
          <div class="label">待处理建议</div>
          <div class="sub">手动模式温区</div>
        </div>
      </div>
    </div>

    <div class="dashboard-grid">
      <div>
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">
            <span class="card-title">${svgChart()} 近24小时温度趋势</span>
            <span class="text-muted" style="font-size:12px">各温区实时温度记录</span>
          </div>
          <div class="card-body">
            <div class="chart-container">
              <canvas id="dash-chart" style="height:220px"></canvas>
            </div>
            <div class="chart-legend" id="dash-legend"></div>
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <span class="card-title">${svgZone()} 温区状态一览</span>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th>名称</th><th>类型</th><th>当前温度</th><th>目标/偏差</th>
                <th>湿度</th><th>设备状态</th><th>控制模式</th><th>所属分组</th>
              </tr></thead>
              <tbody id="dash-zone-rows">
              ${zones.length === 0 ? `<tr><td colspan="8" style="text-align:center;padding:24px;color:var(--text-muted)">暂无温区，请先在「温区管理」中新增</td></tr>` :
                zones.map(z => {
                  const group = z.groupId ? getGroups().find(g => g.id === z.groupId) : null;
                  const tc = tempClass(z);
                  const diff = z.currentTemp != null ? (z.currentTemp - z.targetTemp).toFixed(1) : '-';
                  return `<tr>
                    <td><strong>${z.name}</strong><br><span class="text-muted" style="font-size:11px">${z.code||''}</span></td>
                    <td>${zoneTypeTag(z.type)}</td>
                    <td><span class="zone-temp ${tc}" style="font-size:18px;font-weight:700">${z.currentTemp != null ? z.currentTemp+'℃' : '--'}</span></td>
                    <td class="td-mono">${z.targetTemp}℃ ±${z.deviation}℃<br><span class="text-muted" style="font-size:11px">偏差 ${diff}</span></td>
                    <td>${z.currentHumi != null ? z.currentHumi+'%' : '--'}</td>
                    <td>${deviceStatusTag(z.deviceStatus)}</td>
                    <td><span class="tag ${z.controlMode==='auto'?'tag-info':'tag-neutral'}">${CONTROL_MODE_MAP[z.controlMode]}</span></td>
                    <td class="td-muted">${group ? group.name : '--'}</td>
                  </tr>`;
                }).join('')
              }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div>
        <div class="card" style="margin-bottom:16px">
          <div class="card-header">
            <span class="card-title">${svgAlarm()} 近期活跃告警</span>
          </div>
          <div class="card-body" style="padding:0">
            ${active.length === 0
              ? `<div class="empty-state"><p>当前无活跃告警</p></div>`
              : active.slice(0,6).map(a => {
                  const zone = getZoneById(a.zoneId);
                  return `<div style="padding:12px 16px;border-bottom:1px solid var(--border-light)">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                      ${alarmLevelTag(a.level)}
                      <span style="font-size:11px;color:var(--text-muted)">${fmtTime(a.createdAt,'time')}</span>
                    </div>
                    <div style="font-size:13px;color:var(--text-primary)">${zone ? zone.name : '已删除温区'}</div>
                    <div style="font-size:12px;color:var(--text-secondary);margin-top:2px">${a.description}</div>
                  </div>`;
                }).join('')
            }
          </div>
        </div>

        <div class="card">
          <div class="card-header">
            <span class="card-title">${svgLog()} 近期操作记录</span>
          </div>
          <div class="card-body" style="padding:0">
            ${getLogs().slice(0,8).map(l => `
              <div style="padding:10px 16px;border-bottom:1px solid var(--border-light)">
                <div style="display:flex;justify-content:space-between">
                  <span style="font-size:13px;color:var(--text-primary)">${l.action}</span>
                  <span style="font-size:11px;color:var(--text-muted)">${fmtTime(l.ts,'time')}</span>
                </div>
                <div style="font-size:12px;color:var(--text-muted)">${l.user} · ${l.module}</div>
              </div>
            `).join('') || `<div class="empty-state"><p>暂无操作记录</p></div>`}
          </div>
        </div>
      </div>
    </div>
  `;

  // 绘制折线图
  setTimeout(() => {
    const canvas = document.getElementById('dash-chart');
    const legend = document.getElementById('dash-legend');
    if (!canvas) return;

    const series = zones.slice(0, 8).map((z, i) => {
      const readings = getReadings(z.id);
      return {
        label: z.name,
        color: PALETTE[i % PALETTE.length],
        data: readings
          .filter(r => r.ts > h24ago)
          .map(r => ({ ts: r.ts, value: r.temp })),
      };
    }).filter(s => s.data.length > 0);

    drawLineChart(canvas, series, { yLabel: '温度(℃)', height: 220 });

    if (legend) {
      legend.innerHTML = series.map(s => `
        <div class="legend-item">
          <div class="legend-dot" style="background:${s.color}"></div>
          <span>${s.label}</span>
        </div>
      `).join('');
    }
  }, 50);

  document.getElementById('dash-refresh')?.addEventListener('click', () => {
    renderDashboard(container);
  });
}

// ── 温区管理 ──

let zoneViewMode = 'grid'; // grid | table

function renderZones(container) {
  const zones = getZones();
  const groups = getGroups();
  const isAdmin = getSession()?.role === 'admin';
  const canControl = canDo('zone_control');

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">温区管理</h2>
      <div class="page-actions">
        <button class="btn btn-outline btn-sm" id="zone-view-toggle">切换视图</button>
        ${isAdmin ? `<button class="btn btn-primary" id="zone-add">${svgPlus()} 新增温区</button>` : ''}
      </div>
    </div>
    <div class="filter-bar">
      <input type="text" id="zone-search" placeholder="搜索温区名称或编号">
      <select id="zone-type-filter">
        <option value="">全部类型</option>
        <option value="cold">冷藏</option>
        <option value="freeze">冷冻</option>
        <option value="constant">恒温</option>
      </select>
      <select id="zone-group-filter">
        <option value="">全部分组</option>
        ${groups.map(g => `<option value="${g.id}">${g.name}</option>`).join('')}
      </select>
      <select id="zone-mode-filter">
        <option value="">全部模式</option>
        <option value="manual">手动</option>
        <option value="auto">自动</option>
      </select>
    </div>
    <div id="zone-list-container"></div>
  `;

  const renderList = () => {
    const search = document.getElementById('zone-search')?.value.toLowerCase() || '';
    const typeF = document.getElementById('zone-type-filter')?.value || '';
    const groupF = document.getElementById('zone-group-filter')?.value || '';
    const modeF = document.getElementById('zone-mode-filter')?.value || '';

    let filtered = zones.filter(z => {
      if (search && !z.name.toLowerCase().includes(search) && !(z.code||'').toLowerCase().includes(search)) return false;
      if (typeF && z.type !== typeF) return false;
      if (groupF && z.groupId !== groupF) return false;
      if (modeF && z.controlMode !== modeF) return false;
      return true;
    });

    const listEl = document.getElementById('zone-list-container');
    if (!listEl) return;

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="empty-state">${svgZone()}<p>暂无温区数据</p>${isAdmin ? `<button class="btn btn-primary" id="zone-add-empty">${svgPlus()} 新增温区</button>` : ''}</div>`;
      listEl.querySelector('#zone-add-empty')?.addEventListener('click', () => openZoneForm(null));
      return;
    }

    if (zoneViewMode === 'grid') {
      listEl.innerHTML = `<div class="zone-grid">${filtered.map(z => renderZoneCard(z, isAdmin, canControl)).join('')}</div>`;
    } else {
      listEl.innerHTML = `
        <div class="card">
          <div class="table-wrap">
            <table>
              <thead><tr>
                <th>编号</th><th>名称</th><th>类型</th><th>当前温度</th><th>目标</th>
                <th>偏差</th><th>湿度</th><th>设备</th><th>模式</th><th>分组</th><th>操作</th>
              </tr></thead>
              <tbody>
              ${filtered.map(z => {
                const group = z.groupId ? groups.find(g => g.id === z.groupId) : null;
                return `<tr data-zone="${z.id}">
                  <td class="td-mono td-muted">${z.code||'-'}</td>
                  <td><strong>${z.name}</strong></td>
                  <td>${zoneTypeTag(z.type)}</td>
                  <td><span class="zone-temp ${tempClass(z)}" style="font-size:16px;font-weight:700">${z.currentTemp!=null?z.currentTemp+'℃':'--'}</span></td>
                  <td class="td-mono">${z.targetTemp}℃</td>
                  <td class="td-mono">±${z.deviation}℃</td>
                  <td>${z.currentHumi!=null?z.currentHumi+'%':'--'}</td>
                  <td>${deviceStatusTag(z.deviceStatus)}</td>
                  <td><span class="tag ${z.controlMode==='auto'?'tag-info':'tag-neutral'}">${CONTROL_MODE_MAP[z.controlMode]}</span></td>
                  <td class="td-muted">${group?group.name:'--'}</td>
                  <td>
                    <div style="display:flex;gap:4px">
                      <button class="btn btn-ghost btn-sm zone-detail-btn" data-id="${z.id}">详情</button>
                      ${canControl ? `<button class="btn btn-ghost btn-sm zone-read-btn" data-id="${z.id}">录入读数</button>` : ''}
                      ${isAdmin ? `
                        <button class="btn btn-ghost btn-sm zone-edit-btn" data-id="${z.id}">${svgEdit()}</button>
                        <button class="btn btn-ghost btn-sm zone-del-btn" data-id="${z.id}">${svgTrash()}</button>
                      ` : ''}
                    </div>
                  </td>
                </tr>`;
              }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    bindZoneListEvents(listEl, isAdmin, canControl);
  };

  document.getElementById('zone-search')?.addEventListener('input', renderList);
  document.getElementById('zone-type-filter')?.addEventListener('change', renderList);
  document.getElementById('zone-group-filter')?.addEventListener('change', renderList);
  document.getElementById('zone-mode-filter')?.addEventListener('change', renderList);
  document.getElementById('zone-view-toggle')?.addEventListener('click', () => {
    zoneViewMode = zoneViewMode === 'grid' ? 'table' : 'grid';
    renderList();
  });
  document.getElementById('zone-add')?.addEventListener('click', () => openZoneForm(null, renderList));

  renderList();
}

function renderZoneCard(z, isAdmin, canControl) {
  const group = z.groupId ? getGroups().find(g => g.id === z.groupId) : null;
  const suggestion = calcSuggestion(z);
  const tc = tempClass(z);

  return `
    <div class="zone-card type-${z.type} ${tc === 'alarm' ? 'alarm-active' : ''}">
      <div class="zone-card-top">
        <div>
          <div class="zone-name">${z.name}</div>
          <div class="zone-id">${z.code ? z.code + ' · ' : ''}${ZONE_TYPE_MAP[z.type]}</div>
        </div>
        <div class="zone-temp-display">
          <div class="zone-temp ${tc}">${z.currentTemp != null ? z.currentTemp + '℃' : '--'}</div>
          <div class="zone-target">目标 ${z.targetTemp}℃ ±${z.deviation}℃</div>
        </div>
      </div>
      <div class="zone-metrics">
        <div class="zone-metric">
          <span class="m-label">湿度</span>
          <span class="m-val">${z.currentHumi != null ? z.currentHumi + '%' : '--'}</span>
        </div>
        <div class="zone-metric">
          <span class="m-label">设备状态</span>
          <span class="m-val">${DEVICE_STATUS_MAP[z.deviceStatus]}</span>
        </div>
        <div class="zone-metric">
          <span class="m-label">控制模式</span>
          <span class="m-val">${CONTROL_MODE_MAP[z.controlMode]}</span>
        </div>
        <div class="zone-metric">
          <span class="m-label">所属分组</span>
          <span class="m-val">${group ? group.name : '--'}</span>
        </div>
      </div>
      ${suggestion ? `<div class="suggestion-box" style="font-size:12px">${suggestion.msg}</div>` : ''}
      <div class="zone-actions">
        <button class="btn btn-outline btn-sm zone-detail-btn" data-id="${z.id}">详情/趋势</button>
        ${canControl ? `<button class="btn btn-outline btn-sm zone-read-btn" data-id="${z.id}">录入读数</button>` : ''}
        ${isAdmin ? `
          <button class="btn btn-ghost btn-sm zone-edit-btn" data-id="${z.id}">${svgEdit()}</button>
          <button class="btn btn-ghost btn-sm zone-del-btn" data-id="${z.id}">${svgTrash()}</button>
        ` : ''}
      </div>
    </div>
  `;
}

function bindZoneListEvents(container, isAdmin, canControl) {
  container.querySelectorAll('.zone-detail-btn').forEach(btn => {
    btn.addEventListener('click', () => openZoneDetail(btn.dataset.id));
  });
  container.querySelectorAll('.zone-read-btn').forEach(btn => {
    btn.addEventListener('click', () => openReadingInput(btn.dataset.id));
  });
  if (isAdmin) {
    container.querySelectorAll('.zone-edit-btn').forEach(btn => {
      btn.addEventListener('click', () => openZoneForm(btn.dataset.id, () => renderZones(document.getElementById('content'))));
    });
    container.querySelectorAll('.zone-del-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const z = getZoneById(btn.dataset.id);
        if (!z) return;
        confirmDialog(`确定删除温区「${z.name}」？此操作不可恢复。`, () => {
          deleteZone(z.id);
          toast('温区已删除', 'success');
          renderZones(document.getElementById('content'));
        });
      });
    });
  }
}

function openZoneForm(zoneId, onDone) {
  const zone = zoneId ? getZoneById(zoneId) : null;
  const groups = getGroups();
  const isEdit = !!zone;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-lg">
      <div class="modal-header">
        <h3>${isEdit ? '编辑温区' : '新增温区'}</h3>
        <button class="modal-close" id="zf-close">${svgX()}</button>
      </div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group">
            <label>温区名称 <span class="text-danger">*</span></label>
            <input type="text" id="zf-name" value="${zone?.name||''}" placeholder="例：1号冷藏区">
          </div>
          <div class="form-group">
            <label>温区编号</label>
            <input type="text" id="zf-code" value="${zone?.code||''}" placeholder="例：Z001">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>温区类型 <span class="text-danger">*</span></label>
            <select id="zf-type">
              <option value="cold" ${(zone?.type||'cold')==='cold'?'selected':''}>冷藏</option>
              <option value="freeze" ${zone?.type==='freeze'?'selected':''}>冷冻</option>
              <option value="constant" ${zone?.type==='constant'?'selected':''}>恒温</option>
            </select>
          </div>
          <div class="form-group">
            <label>控制模式</label>
            <select id="zf-mode">
              <option value="manual" ${(zone?.controlMode||'manual')==='manual'?'selected':''}>手动</option>
              <option value="auto" ${zone?.controlMode==='auto'?'selected':''}>自动</option>
            </select>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>目标温度(℃) <span class="text-danger">*</span></label>
            <input type="number" id="zf-target" value="${zone?.targetTemp??''}" step="0.1" placeholder="-18">
          </div>
          <div class="form-group">
            <label>允许偏差(℃) <span class="text-danger">*</span></label>
            <input type="number" id="zf-deviation" value="${zone?.deviation??''}" step="0.1" min="0" placeholder="2">
            <div class="form-hint">温度超出「目标±偏差」时触发告警</div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>湿度目标(%)</label>
            <input type="number" id="zf-humi" value="${zone?.targetHumi??''}" step="1" min="0" max="100" placeholder="留空表示不监控">
          </div>
          <div class="form-group">
            <label>优先级 <span class="text-secondary">(1=最高)</span></label>
            <input type="number" id="zf-priority" value="${zone?.priority??5}" min="1" max="10" step="1">
            <div class="form-hint">同组多温区时，按优先级分配制冷资源</div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>所属分组</label>
            <select id="zf-group">
              <option value="">不加入分组</option>
              ${groups.map(g => `<option value="${g.id}" ${zone?.groupId===g.id?'selected':''}>${g.name}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>设备状态</label>
            <select id="zf-device">
              <option value="idle" ${(zone?.deviceStatus||'idle')==='idle'?'selected':''}>待机</option>
              <option value="running" ${zone?.deviceStatus==='running'?'selected':''}>运行中</option>
              <option value="fault" ${zone?.deviceStatus==='fault'?'selected':''}>故障</option>
              <option value="offline" ${zone?.deviceStatus==='offline'?'selected':''}>离线</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>备注</label>
          <textarea id="zf-remark" placeholder="可选，填写温区位置、用途等信息">${zone?.remark||''}</textarea>
        </div>
        <div id="zf-err" class="form-error"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" id="zf-cancel">取消</button>
        <button class="btn btn-primary" id="zf-save">保存</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector('#zf-close').onclick = close;
  overlay.querySelector('#zf-cancel').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };

  overlay.querySelector('#zf-save').onclick = () => {
    const name = overlay.querySelector('#zf-name').value.trim();
    const code = overlay.querySelector('#zf-code').value.trim();
    const type = overlay.querySelector('#zf-type').value;
    const mode = overlay.querySelector('#zf-mode').value;
    const targetT = parseFloat(overlay.querySelector('#zf-target').value);
    const deviation = parseFloat(overlay.querySelector('#zf-deviation').value);
    const humiV = overlay.querySelector('#zf-humi').value.trim();
    const priority = parseInt(overlay.querySelector('#zf-priority').value) || 5;
    const groupId = overlay.querySelector('#zf-group').value || null;
    const deviceStatus = overlay.querySelector('#zf-device').value;
    const remark = overlay.querySelector('#zf-remark').value.trim();
    const errEl = overlay.querySelector('#zf-err');

    if (!name) { errEl.textContent = '请填写温区名称'; return; }
    if (isNaN(targetT)) { errEl.textContent = '请填写目标温度'; return; }
    if (isNaN(deviation) || deviation < 0) { errEl.textContent = '允许偏差必须为非负数'; return; }

    const data = {
      code, name, type, controlMode: mode, targetTemp: targetT, deviation,
      targetHumi: humiV ? parseFloat(humiV) : null,
      priority, groupId, deviceStatus, remark,
    };

    if (isEdit) {
      updateZone(zone.id, data);
      toast('温区已更新', 'success');
    } else {
      addZone(data);
      toast('温区已新增', 'success');
    }
    close();
    if (onDone) onDone();
    else renderZones(document.getElementById('content'));
  };
}

function openZoneDetail(zoneId) {
  const zone = getZoneById(zoneId);
  if (!zone) return;
  const readings = getReadings(zoneId);
  const group = zone.groupId ? getGroups().find(g => g.id === zone.groupId) : null;
  const suggestion = calcSuggestion(zone);
  const canControl = canDo('zone_control');
  const isAdmin = getSession()?.role === 'admin';

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-lg">
      <div class="modal-header">
        <h3>${zone.name} — 详情</h3>
        <button class="modal-close" id="zd-close">${svgX()}</button>
      </div>
      <div class="modal-body">
        <div class="form-row" style="margin-bottom:0">
          <div>
            <table style="width:100%">
              <tr><td class="text-muted" style="padding:6px 0;width:90px">编号</td><td>${zone.code||'--'}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">类型</td><td>${ZONE_TYPE_MAP[zone.type]}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">目标温度</td><td>${zone.targetTemp}℃ ±${zone.deviation}℃</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">当前温度</td><td><strong class="zone-temp ${tempClass(zone)}" style="font-size:18px">${zone.currentTemp!=null?zone.currentTemp+'℃':'--'}</strong></td></tr>
              <tr><td class="text-muted" style="padding:6px 0">湿度</td><td>${zone.currentHumi!=null?zone.currentHumi+'%':'--'} ${zone.targetHumi!=null?'(目标'+zone.targetHumi+'%)':''}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">设备状态</td><td>${deviceStatusTag(zone.deviceStatus)}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">控制模式</td><td>${CONTROL_MODE_MAP[zone.controlMode]}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">所属分组</td><td>${group?group.name:'--'}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">优先级</td><td>${zone.priority}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">最后读数</td><td>${zone.lastReadAt?fmtTime(zone.lastReadAt):'--'}</td></tr>
              <tr><td class="text-muted" style="padding:6px 0">备注</td><td>${zone.remark||'--'}</td></tr>
            </table>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px">
            ${suggestion ? `<div class="suggestion-box">${svgChart()} ${suggestion.msg}</div>` : ''}
            ${canControl ? `
              <div class="card" style="padding:14px">
                <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px">手动控制设备</div>
                <div style="display:flex;flex-wrap:wrap;gap:6px">
                  <button class="btn btn-outline btn-sm zd-ctrl" data-status="running">启动制冷</button>
                  <button class="btn btn-outline btn-sm zd-ctrl" data-status="idle">停止制冷</button>
                  <button class="btn btn-outline btn-sm zd-ctrl" data-status="fault">标记故障</button>
                  <button class="btn btn-outline btn-sm zd-ctrl" data-status="offline">标记离线</button>
                </div>
              </div>
            ` : ''}
            ${canControl ? `
              <button class="btn btn-outline" id="zd-read-btn">录入最新读数</button>
            ` : ''}
          </div>
        </div>

        <div class="divider"></div>
        <div style="font-size:13px;font-weight:600;margin-bottom:10px">近7日温度趋势</div>
        <canvas id="zd-chart" style="height:180px"></canvas>
      </div>
      <div class="modal-footer">
        ${isAdmin ? `<button class="btn btn-outline" id="zd-edit">编辑温区</button>` : ''}
        <button class="btn btn-outline" id="zd-close2">关闭</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector('#zd-close').onclick = close;
  overlay.querySelector('#zd-close2').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };

  overlay.querySelector('#zd-edit')?.addEventListener('click', () => {
    close();
    openZoneForm(zoneId, () => renderZones(document.getElementById('content')));
  });

  overlay.querySelector('#zd-read-btn')?.addEventListener('click', () => {
    close();
    openReadingInput(zoneId);
  });

  overlay.querySelectorAll('.zd-ctrl').forEach(btn => {
    btn.addEventListener('click', () => {
      const status = btn.dataset.status;
      setDeviceStatus(zoneId, status);
      toast(`设备状态已设为「${DEVICE_STATUS_MAP[status]}」`, 'success');
      if (status === 'fault') {
        triggerFaultAlarm(zoneId, `${zone.name} 手动标记设备故障`);
      }
      close();
    });
  });

  setTimeout(() => {
    const canvas = overlay.querySelector('#zd-chart');
    if (!canvas) return;
    const series = [{
      label: zone.name,
      data: readings.map(r => ({ ts: r.ts, value: r.temp })),
      color: PALETTE[0],
    }];
    drawLineChart(canvas, series, {
      height: 180,
      targetLines: [
        { value: zone.targetTemp, color: '#d29922', label: `目标 ${zone.targetTemp}℃` },
        { value: zone.targetTemp + zone.deviation, color: '#da363344' },
        { value: zone.targetTemp - zone.deviation, color: '#da363344' },
      ],
    });
  }, 50);
}

function openReadingInput(zoneId) {
  const zone = getZoneById(zoneId);
  if (!zone) return;

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-sm">
      <div class="modal-header">
        <h3>${zone.name} — 录入读数</h3>
        <button class="modal-close" id="ri-close">${svgX()}</button>
      </div>
      <div class="modal-body">
        <div class="form-group">
          <label>当前温度(℃) <span class="text-danger">*</span></label>
          <input type="number" id="ri-temp" step="0.1" placeholder="${zone.targetTemp}" value="${zone.currentTemp??''}">
          <div class="form-hint">目标：${zone.targetTemp}℃ ±${zone.deviation}℃</div>
        </div>
        <div class="form-group">
          <label>当前湿度(%)</label>
          <input type="number" id="ri-humi" step="1" min="0" max="100" value="${zone.currentHumi??''}" placeholder="留空跳过">
        </div>
        <div id="ri-err" class="form-error"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" id="ri-cancel">取消</button>
        <button class="btn btn-primary" id="ri-ok">提交</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector('#ri-close').onclick = close;
  overlay.querySelector('#ri-cancel').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };

  overlay.querySelector('#ri-ok').onclick = () => {
    const tempV = overlay.querySelector('#ri-temp').value.trim();
    const humiV = overlay.querySelector('#ri-humi').value.trim();
    const errEl = overlay.querySelector('#ri-err');

    if (!tempV) { errEl.textContent = '请填写温度'; return; }
    const temp = parseFloat(tempV);
    if (isNaN(temp)) { errEl.textContent = '温度格式不正确'; return; }

    const humi = humiV ? parseFloat(humiV) : null;

    submitReading(zoneId, temp, humi);
    toast('读数已录入', 'success');
    close();
    // 如果当前在温区页则刷新
    const content = document.getElementById('content');
    if (content && content.querySelector('.zone-grid, .zone-card')) {
      renderZones(content);
    }
    // 更新顶栏告警数
    updateHeaderAlarmCount();
  };
}

// ── 分组协同控制 ──

function renderGroups(container) {
  const groups = getGroups();
  const zones = getZones();
  const isAdmin = getSession()?.role === 'admin';
  const canControl = canDo('group_control');

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">分组协同控制</h2>
      <div class="page-actions">
        ${isAdmin ? `<button class="btn btn-primary" id="grp-add">${svgPlus()} 新增分组</button>` : ''}
      </div>
    </div>

    ${groups.length === 0
      ? `<div class="empty-state">${svgGroup()}<p>暂无分组，将相关温区加入分组后可以进行协同控制</p>${isAdmin?`<button class="btn btn-primary" id="grp-add-empty">${svgPlus()} 新增分组</button>`:''}</div>`
      : groups.map(g => renderGroupPanel(g, zones, isAdmin, canControl)).join('')
    }

    <canvas id="grp-bar-chart" style="height:160px;margin-top:16px"></canvas>
  `;

  document.getElementById('grp-add')?.addEventListener('click', () => openGroupForm(null, () => renderGroups(container)));
  document.getElementById('grp-add-empty')?.addEventListener('click', () => openGroupForm(null, () => renderGroups(container)));

  container.querySelectorAll('.grp-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => openGroupForm(btn.dataset.id, () => renderGroups(container)));
  });
  container.querySelectorAll('.grp-del-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const g = groups.find(g => g.id === btn.dataset.id);
      if (!g) return;
      confirmDialog(`确定删除分组「${g.name}」？成员温区的分组关联也将清除。`, () => {
        deleteGroup(g.id);
        toast('分组已删除', 'success');
        renderGroups(container);
      });
    });
  });

  if (canControl) {
    container.querySelectorAll('.grp-cool-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const gid = btn.dataset.id;
        const g = groups.find(g => g.id === gid);
        confirmDialog(`确认对「${g?.name}」执行联动启动制冷？`, () => {
          groupBatchControl(gid, 'cool_all');
          toast('联动启动已执行', 'success');
          renderGroups(container);
        });
      });
    });
    container.querySelectorAll('.grp-stop-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const gid = btn.dataset.id;
        const g = groups.find(g => g.id === gid);
        confirmDialog(`确认对「${g?.name}」执行联动停止制冷？`, () => {
          groupBatchControl(gid, 'stop_all');
          toast('联动停止已执行', 'success');
          renderGroups(container);
        });
      });
    });
  }

  // 绘制分组状态柱状图
  setTimeout(() => {
    const canvas = document.getElementById('grp-bar-chart');
    if (!canvas || groups.length === 0) return;
    const data = groups.map(g => {
      const members = zones.filter(z => g.memberIds.includes(z.id));
      return {
        label: g.name,
        running: members.filter(z => z.deviceStatus === 'running').length,
        waiting: members.filter(z => {
          const s = calcSuggestion(z);
          return s && s.action === 'queue';
        }).length,
        idle: members.filter(z => z.deviceStatus === 'idle').length,
      };
    });
    drawGroupBar(canvas, data);
  }, 50);
}

function renderGroupPanel(g, zones, isAdmin, canControl) {
  const members = zones.filter(z => g.memberIds.includes(z.id));
  const running = members.filter(z => z.deviceStatus === 'running').length;
  const idle = members.filter(z => z.deviceStatus === 'idle').length;
  const fault = members.filter(z => z.deviceStatus === 'fault').length;

  return `
    <div class="group-panel">
      <div class="group-panel-header">
        <div>
          <strong>${g.name}</strong>
          <span class="text-muted" style="font-size:12px;margin-left:10px">并发上限 ${g.concurrLimit} · 优先级 ${g.priority} · ${g.loadBalance?'均衡分配':'顺序分配'}</span>
        </div>
        <div style="display:flex;gap:6px">
          ${canControl ? `
            <button class="btn btn-outline btn-sm grp-cool-btn" data-id="${g.id}">联动启动制冷</button>
            <button class="btn btn-outline btn-sm grp-stop-btn" data-id="${g.id}">联动停止</button>
          ` : ''}
          ${isAdmin ? `
            <button class="btn btn-ghost btn-sm grp-edit-btn" data-id="${g.id}">${svgEdit()}</button>
            <button class="btn btn-ghost btn-sm grp-del-btn" data-id="${g.id}">${svgTrash()}</button>
          ` : ''}
        </div>
      </div>
      <div class="group-panel-body">
        <div style="display:flex;gap:16px;margin-bottom:12px;font-size:12px">
          <span><span style="color:var(--success)">●</span> 运行中 ${running}</span>
          <span><span style="color:var(--text-muted)">●</span> 待机 ${idle}</span>
          <span><span style="color:var(--danger)">●</span> 故障 ${fault}</span>
          <span class="text-muted">共 ${members.length} 个温区</span>
        </div>
        ${members.length === 0
          ? `<p class="text-muted" style="font-size:12px">暂无成员温区</p>`
          : `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px">
              ${members.map(z => {
                const suggestion = calcSuggestion(z);
                return `<div style="background:var(--bg-base);border:1px solid var(--border);border-radius:var(--radius);padding:10px">
                  <div style="font-size:13px;font-weight:600">${z.name}</div>
                  <div style="display:flex;align-items:center;gap:6px;margin-top:6px">
                    ${deviceStatusTag(z.deviceStatus)}
                    <span style="font-size:13px;font-weight:700" class="zone-temp ${tempClass(z)}">${z.currentTemp!=null?z.currentTemp+'℃':'--'}</span>
                  </div>
                  ${suggestion ? `<div style="font-size:11px;color:var(--warn);margin-top:4px">${suggestion.msg}</div>` : ''}
                </div>`;
              }).join('')}
            </div>`
        }
      </div>
    </div>
  `;
}

function openGroupForm(groupId, onDone) {
  const group = groupId ? getGroups().find(g => g.id === groupId) : null;
  const isEdit = !!group;
  const zones = getZones();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-lg">
      <div class="modal-header">
        <h3>${isEdit ? '编辑分组' : '新增分组'}</h3>
        <button class="modal-close" id="gf-close">${svgX()}</button>
      </div>
      <div class="modal-body">
        <div class="form-row">
          <div class="form-group">
            <label>分组名称 <span class="text-danger">*</span></label>
            <input type="text" id="gf-name" value="${group?.name||''}" placeholder="例：主仓区">
          </div>
          <div class="form-group">
            <label>优先级</label>
            <input type="number" id="gf-priority" value="${group?.priority||5}" min="1" max="10">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>并发制冷上限</label>
            <input type="number" id="gf-concurr" value="${group?.concurrLimit||2}" min="1" step="1">
            <div class="form-hint">同组内同时运行制冷的最大温区数量</div>
          </div>
          <div class="form-group">
            <label>负载均衡</label>
            <select id="gf-balance">
              <option value="1" ${group?.loadBalance!==false?'selected':''}>开启（均衡分配）</option>
              <option value="0" ${group?.loadBalance===false?'selected':''}>关闭（顺序分配）</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>备注</label>
          <textarea id="gf-remark" rows="2">${group?.remark||''}</textarea>
        </div>
        <div class="form-group">
          <label>成员温区</label>
          <div style="background:var(--bg-base);border:1px solid var(--border);border-radius:var(--radius);padding:10px;max-height:200px;overflow-y:auto">
            ${zones.length === 0
              ? `<p class="text-muted" style="font-size:12px">暂无温区可添加</p>`
              : zones.map(z => `
                <label style="display:flex;align-items:center;gap:8px;padding:5px 0;cursor:pointer">
                  <input type="checkbox" class="gf-member" value="${z.id}" ${(group?.memberIds||[]).includes(z.id)?'checked':''}>
                  <span>${z.name}</span>
                  <span class="text-muted" style="font-size:11px">${ZONE_TYPE_MAP[z.type]}</span>
                </label>
              `).join('')
            }
          </div>
        </div>
        <div id="gf-err" class="form-error"></div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" id="gf-cancel">取消</button>
        <button class="btn btn-primary" id="gf-save">保存</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector('#gf-close').onclick = close;
  overlay.querySelector('#gf-cancel').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };

  overlay.querySelector('#gf-save').onclick = () => {
    const name = overlay.querySelector('#gf-name').value.trim();
    const priority = parseInt(overlay.querySelector('#gf-priority').value) || 5;
    const concurrLimit = parseInt(overlay.querySelector('#gf-concurr').value) || 2;
    const loadBalance = overlay.querySelector('#gf-balance').value === '1';
    const remark = overlay.querySelector('#gf-remark').value.trim();
    const memberIds = [...overlay.querySelectorAll('.gf-member:checked')].map(el => el.value);
    const errEl = overlay.querySelector('#gf-err');

    if (!name) { errEl.textContent = '请填写分组名称'; return; }

    const data = { name, priority, concurrLimit, loadBalance, remark, memberIds };

    if (isEdit) {
      updateGroup(group.id, data);
      // 同步更新成员温区的 groupId
      zones.forEach(z => {
        if (memberIds.includes(z.id)) {
          if (z.groupId !== group.id) updateZone(z.id, { groupId: group.id });
        } else if (z.groupId === group.id) {
          updateZone(z.id, { groupId: null });
        }
      });
      toast('分组已更新', 'success');
    } else {
      const newGroup = addGroup(data);
      // 更新成员温区的 groupId
      memberIds.forEach(mid => updateZone(mid, { groupId: newGroup.id }));
      toast('分组已新增', 'success');
    }
    close();
    if (onDone) onDone();
  };
}

// ── 告警中心 ──

let alarmPage = 1;
const ALARM_PAGE_SIZE = 20;

function renderAlarms(container) {
  const alarms = getAlarms();
  const zones = getZones();
  const canHandle = canDo('alarm_handle');

  const filterAndRender = () => {
    const status = document.getElementById('alm-status')?.value || '';
    const level = document.getElementById('alm-level')?.value || '';
    const zoneId = document.getElementById('alm-zone')?.value || '';
    const keyword = document.getElementById('alm-search')?.value.toLowerCase() || '';

    let filtered = alarms.filter(a => {
      if (status && a.status !== status) return false;
      if (level && a.level !== level) return false;
      if (zoneId && a.zoneId !== zoneId) return false;
      if (keyword && !a.description.toLowerCase().includes(keyword)) return false;
      return true;
    });

    filtered.sort((a, b) => b.createdAt - a.createdAt);

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / ALARM_PAGE_SIZE));
    if (alarmPage > totalPages) alarmPage = 1;
    const paged = filtered.slice((alarmPage - 1) * ALARM_PAGE_SIZE, alarmPage * ALARM_PAGE_SIZE);

    const tbody = document.getElementById('alm-tbody');
    const pager = document.getElementById('alm-pager');
    if (!tbody) return;

    tbody.innerHTML = paged.length === 0
      ? `<tr><td colspan="7" style="text-align:center;padding:32px;color:var(--text-muted)">没有符合条件的告警记录</td></tr>`
      : paged.map(a => {
          const zone = zones.find(z => z.id === a.zoneId);
          return `<tr>
            <td>${alarmLevelTag(a.level)}</td>
            <td>${ALARM_TYPE_MAP[a.type] || a.type}</td>
            <td>${zone ? `<button class="btn btn-ghost btn-sm alm-goto" data-zone="${a.zoneId}" style="padding:2px 6px">${zone.name}</button>` : '<span class="text-muted">已删除</span>'}</td>
            <td style="max-width:280px;font-size:12px;color:var(--text-secondary)">${a.description}</td>
            <td>${alarmStatusTag(a.status)}</td>
            <td class="td-muted td-mono" style="font-size:11px">${fmtTime(a.createdAt)}</td>
            <td>
              ${a.status === 'active' && canHandle
                ? `<button class="btn btn-ghost btn-sm alm-confirm" data-id="${a.id}">确认</button>
                   <button class="btn btn-ghost btn-sm alm-close" data-id="${a.id}">关闭</button>`
                : a.status === 'confirmed' && canHandle
                  ? `<button class="btn btn-ghost btn-sm alm-close" data-id="${a.id}">关闭</button>`
                  : ''
              }
            </td>
          </tr>`;
        }).join('');

    if (pager) {
      pager.innerHTML = `
        <button class="page-btn" id="alm-prev" ${alarmPage<=1?'disabled':''}>&#8249;</button>
        <span style="font-size:12px;color:var(--text-muted)">第 ${alarmPage}/${totalPages} 页，共 ${total} 条</span>
        <button class="page-btn" id="alm-next" ${alarmPage>=totalPages?'disabled':''}>&#8250;</button>
      `;
      document.getElementById('alm-prev')?.addEventListener('click', () => { alarmPage--; filterAndRender(); });
      document.getElementById('alm-next')?.addEventListener('click', () => { alarmPage++; filterAndRender(); });
    }

    tbody.querySelectorAll('.alm-confirm').forEach(btn => {
      btn.addEventListener('click', () => {
        confirmAlarm(btn.dataset.id);
        toast('告警已确认', 'success');
        updateHeaderAlarmCount();
        filterAndRender();
      });
    });
    tbody.querySelectorAll('.alm-close').forEach(btn => {
      btn.addEventListener('click', () => {
        closeAlarm(btn.dataset.id);
        toast('告警已关闭', 'success');
        updateHeaderAlarmCount();
        filterAndRender();
      });
    });
    tbody.querySelectorAll('.alm-goto').forEach(btn => {
      btn.addEventListener('click', () => {
        navigateTo('zones');
        setTimeout(() => openZoneDetail(btn.dataset.zone), 100);
      });
    });
  };

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">告警中心</h2>
      <div class="page-actions">
        <button class="btn btn-outline btn-sm" id="alm-export">${svgExport()} 导出</button>
      </div>
    </div>
    <div class="filter-bar">
      <input type="text" id="alm-search" placeholder="搜索告警描述">
      <select id="alm-status">
        <option value="">全部状态</option>
        <option value="active">活跃</option>
        <option value="confirmed">已确认</option>
        <option value="closed">已关闭</option>
        <option value="recovered">已恢复</option>
      </select>
      <select id="alm-level">
        <option value="">全部级别</option>
        <option value="critical">严重</option>
        <option value="warn">警告</option>
        <option value="info">提示</option>
      </select>
      <select id="alm-zone">
        <option value="">全部温区</option>
        ${zones.map(z => `<option value="${z.id}">${z.name}</option>`).join('')}
      </select>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>级别</th><th>类型</th><th>温区</th><th>描述</th><th>状态</th><th>时间</th><th>操作</th>
          </tr></thead>
          <tbody id="alm-tbody"></tbody>
        </table>
      </div>
      <div class="pagination" id="alm-pager"></div>
    </div>
  `;

  ['alm-search','alm-status','alm-level','alm-zone'].forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => { alarmPage=1; filterAndRender(); });
    document.getElementById(id)?.addEventListener('input', () => { alarmPage=1; filterAndRender(); });
  });

  document.getElementById('alm-export')?.addEventListener('click', () => {
    const all = getAlarms();
    downloadFile(exportAlarms(all), `告警记录_${fmtTime(Date.now(),'date')}.json`);
    toast('导出成功', 'success');
  });

  filterAndRender();
}

// ── 日志与回放 ──

let logPage = 1;
const LOG_PAGE_SIZE = 30;
let replayTimer = null;

function renderLogs(container) {
  const logs = getLogs();

  const filterAndRender = () => {
    const keyword = document.getElementById('log-search')?.value.toLowerCase() || '';
    const user = document.getElementById('log-user')?.value || '';
    const module = document.getElementById('log-module')?.value || '';
    const dateFrom = document.getElementById('log-from')?.value || '';
    const dateTo = document.getElementById('log-to')?.value || '';

    let filtered = logs.filter(l => {
      if (keyword && !l.action.toLowerCase().includes(keyword) && !l.detail.toLowerCase().includes(keyword)) return false;
      if (user && l.user !== user) return false;
      if (module && l.module !== module) return false;
      if (dateFrom && l.ts < new Date(dateFrom).getTime()) return false;
      if (dateTo && l.ts > new Date(dateTo + 'T23:59:59').getTime()) return false;
      return true;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / LOG_PAGE_SIZE));
    if (logPage > totalPages) logPage = 1;
    const paged = filtered.slice((logPage - 1) * LOG_PAGE_SIZE, logPage * LOG_PAGE_SIZE);

    const tbody = document.getElementById('log-tbody');
    const pager = document.getElementById('log-pager');
    if (!tbody) return;

    tbody.innerHTML = paged.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:32px;color:var(--text-muted)">没有符合条件的日志</td></tr>`
      : paged.map(l => `<tr>
          <td class="td-mono td-muted" style="font-size:11px;white-space:nowrap">${fmtTime(l.ts)}</td>
          <td>${l.user}</td>
          <td>${l.module}</td>
          <td><strong>${l.action}</strong></td>
          <td style="font-size:12px;color:var(--text-secondary);max-width:300px">${l.detail}</td>
        </tr>`).join('');

    if (pager) {
      pager.innerHTML = `
        <button class="page-btn" id="log-prev" ${logPage<=1?'disabled':''}>&#8249;</button>
        <span style="font-size:12px;color:var(--text-muted)">第 ${logPage}/${totalPages} 页，共 ${total} 条</span>
        <button class="page-btn" id="log-next" ${logPage>=totalPages?'disabled':''}>&#8250;</button>
      `;
      document.getElementById('log-prev')?.addEventListener('click', () => { logPage--; filterAndRender(); });
      document.getElementById('log-next')?.addEventListener('click', () => { logPage++; filterAndRender(); });
    }

    // 回放区域用过滤后的数据
    window._replayLogs = [...filtered].reverse(); // 时间正序
  };

  // 获取用户列表和模块列表用于筛选
  const users = [...new Set(logs.map(l => l.user))];
  const modules = [...new Set(logs.map(l => l.module))];

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">日志与回放</h2>
      <div class="page-actions">
        <button class="btn btn-outline btn-sm" id="log-export">${svgExport()} 导出日志</button>
        <button class="btn btn-primary btn-sm" id="log-replay-btn">${svgPlay()} 操作回放</button>
      </div>
    </div>
    <div class="filter-bar">
      <input type="text" id="log-search" placeholder="搜索动作或详情">
      <select id="log-user">
        <option value="">全部用户</option>
        ${users.map(u => `<option value="${u}">${u}</option>`).join('')}
      </select>
      <select id="log-module">
        <option value="">全部模块</option>
        ${modules.map(m => `<option value="${m}">${m}</option>`).join('')}
      </select>
      <input type="date" id="log-from" style="width:140px">
      <span class="text-muted">至</span>
      <input type="date" id="log-to" style="width:140px">
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>时间</th><th>用户</th><th>模块</th><th>动作</th><th>详情</th>
          </tr></thead>
          <tbody id="log-tbody"></tbody>
        </table>
      </div>
      <div class="pagination" id="log-pager"></div>
    </div>
  `;

  ['log-search','log-user','log-module','log-from','log-to'].forEach(id => {
    const el = document.getElementById(id);
    el?.addEventListener('change', () => { logPage=1; filterAndRender(); });
    el?.addEventListener('input', () => { logPage=1; filterAndRender(); });
  });

  document.getElementById('log-export')?.addEventListener('click', () => {
    const all = getLogs();
    downloadFile(exportLogs(all), `操作日志_${fmtTime(Date.now(),'date')}.json`);
    toast('日志导出成功', 'success');
  });

  document.getElementById('log-replay-btn')?.addEventListener('click', () => {
    openReplayPanel(window._replayLogs || []);
  });

  filterAndRender();
}

function openReplayPanel(logs) {
  if (logs.length === 0) {
    toast('当前筛选条件下没有可回放的日志', 'warn');
    return;
  }

  if (replayTimer) {
    clearInterval(replayTimer);
    replayTimer = null;
  }

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-lg">
      <div class="modal-header">
        <h3>操作轨迹回放</h3>
        <button class="modal-close" id="rp-close">${svgX()}</button>
      </div>
      <div class="modal-body">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:14px">
          <button class="btn btn-primary btn-sm" id="rp-start">${svgPlay()} 开始回放</button>
          <button class="btn btn-outline btn-sm" id="rp-stop" disabled>暂停</button>
          <span class="text-muted" style="font-size:12px">共 ${logs.length} 条操作记录，按时间顺序播放</span>
        </div>
        <div class="timeline" id="rp-timeline">
          ${logs.map((l, i) => `
            <div class="timeline-item" id="rp-item-${i}">
              <div class="timeline-time">${fmtTime(l.ts)}</div>
              <div class="timeline-action">${l.user} · ${l.module} · <strong>${l.action}</strong></div>
              ${l.detail ? `<div class="timeline-detail">${l.detail}</div>` : ''}
            </div>
          `).join('')}
        </div>
      </div>
      <div class="modal-footer">
        <button class="btn btn-outline" id="rp-close2">关闭</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  const close = () => {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    overlay.remove();
  };
  overlay.querySelector('#rp-close').onclick = close;
  overlay.querySelector('#rp-close2').onclick = close;
  overlay.onclick = e => { if (e.target === overlay) close(); };

  let idx = 0;

  const startBtn = overlay.querySelector('#rp-start');
  const stopBtn = overlay.querySelector('#rp-stop');

  startBtn.addEventListener('click', () => {
    if (replayTimer) return;
    startBtn.disabled = true;
    stopBtn.disabled = false;
    // 先清除所有高亮
    overlay.querySelectorAll('.timeline-item').forEach(el => el.classList.remove('active'));
    idx = 0;

    replayTimer = setInterval(() => {
      if (idx >= logs.length) {
        clearInterval(replayTimer);
        replayTimer = null;
        startBtn.disabled = false;
        stopBtn.disabled = true;
        return;
      }
      // 移除上一个高亮
      if (idx > 0) {
        overlay.querySelector(`#rp-item-${idx - 1}`)?.classList.remove('active');
      }
      const item = overlay.querySelector(`#rp-item-${idx}`);
      if (item) {
        item.classList.add('active');
        item.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      idx++;
    }, 600);
  });

  stopBtn.addEventListener('click', () => {
    if (replayTimer) { clearInterval(replayTimer); replayTimer = null; }
    startBtn.disabled = false;
    stopBtn.disabled = true;
  });
}

// ── 账号与权限 ──

function renderUsers(container) {
  const session = getSession();
  const isAdmin = session?.role === 'admin';

  if (!isAdmin) {
    container.innerHTML = `<div class="no-permission">${svgUser()}<p>需要管理员权限</p></div>`;
    return;
  }

  const renderList = () => {
    const users = getUsers();
    const tbody = document.getElementById('usr-tbody');
    if (!tbody) return;
    tbody.innerHTML = users.map(u => `<tr>
      <td>${u.username}</td>
      <td><span class="role-${u.role}">${ROLE_MAP[u.role]}</span></td>
      <td>${u.enabled ? '<span class="tag tag-success">启用</span>' : '<span class="tag tag-neutral">禁用</span>'}</td>
      <td class="td-mono td-muted" style="font-size:11px">${u.lastLogin ? fmtTime(u.lastLogin) : '--'}</td>
      <td class="td-mono td-muted" style="font-size:11px">${fmtTime(u.createdAt)}</td>
      <td>
        ${u.id !== session.userId ? `
          <button class="btn btn-ghost btn-sm usr-toggle" data-id="${u.id}" data-enabled="${u.enabled}">${u.enabled?'禁用':'启用'}</button>
          <button class="btn btn-ghost btn-sm usr-reset" data-id="${u.id}" data-name="${u.username}">重置密码</button>
          <button class="btn btn-ghost btn-sm usr-role" data-id="${u.id}" data-role="${u.role}" data-name="${u.username}">切换角色</button>
          <button class="btn btn-ghost btn-sm usr-del" data-id="${u.id}" data-name="${u.username}">${svgTrash()}</button>
        ` : '<span class="text-muted" style="font-size:12px">当前账号</span>'}
      </td>
    </tr>`).join('');

    tbody.querySelectorAll('.usr-toggle').forEach(btn => {
      btn.addEventListener('click', () => {
        toggleUser(btn.dataset.id, btn.dataset.enabled === 'true' ? false : true);
        renderList();
        toast('账号状态已更新', 'success');
      });
    });

    tbody.querySelectorAll('.usr-reset').forEach(btn => {
      btn.addEventListener('click', () => {
        promptDialog(`重置「${btn.dataset.name}」的密码`, [
          { key: 'pwd', label: '新密码', type: 'password', required: true, placeholder: '请输入新密码（至少6位）' },
          { key: 'pwd2', label: '确认密码', type: 'password', required: true, placeholder: '再次输入新密码' },
        ], async (data, close) => {
          if (data.pwd.length < 6) throw new Error('密码不能少于6位');
          if (data.pwd !== data.pwd2) throw new Error('两次密码不一致');
          await resetPassword(btn.dataset.id, data.pwd);
          close();
          toast('密码已重置', 'success');
        });
      });
    });

    tbody.querySelectorAll('.usr-role').forEach(btn => {
      btn.addEventListener('click', () => {
        const roles = ['admin','operator','viewer'].filter(r => r !== btn.dataset.role);
        promptDialog(`切换「${btn.dataset.name}」的角色`, [
          { key: 'role', label: '新角色', type: 'select', value: roles[0],
            options: [
              { value: 'admin', label: '管理员' },
              { value: 'operator', label: '操作员' },
              { value: 'viewer', label: '查看员' },
            ]
          }
        ], (data, close) => {
          changeRole(btn.dataset.id, data.role);
          close();
          renderList();
          toast('角色已更新', 'success');
        });
      });
    });

    tbody.querySelectorAll('.usr-del').forEach(btn => {
      btn.addEventListener('click', () => {
        confirmDialog(`确定删除账号「${btn.dataset.name}」？`, () => {
          try {
            deleteUser(btn.dataset.id);
            renderList();
            toast('账号已删除', 'success');
          } catch (e) {
            toast(e.message, 'error');
          }
        });
      });
    });
  };

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">账号与权限</h2>
      <div class="page-actions">
        <button class="btn btn-primary" id="usr-add">${svgPlus()} 新增账号</button>
      </div>
    </div>
    <div class="card">
      <div class="table-wrap">
        <table>
          <thead><tr>
            <th>用户名</th><th>角色</th><th>状态</th><th>最后登录</th><th>创建时间</th><th>操作</th>
          </tr></thead>
          <tbody id="usr-tbody"></tbody>
        </table>
      </div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="card-header"><span class="card-title">角色权限说明</span></div>
      <div class="card-body">
        <table>
          <thead><tr><th>功能</th><th>管理员</th><th>操作员</th><th>查看员</th></tr></thead>
          <tbody>
            <tr><td>查看监控仪表盘</td><td class="text-success">✓</td><td class="text-success">✓</td><td class="text-success">✓</td></tr>
            <tr><td>录入温湿度读数</td><td class="text-success">✓</td><td class="text-success">✓</td><td class="text-danger">✗</td></tr>
            <tr><td>手动控制设备</td><td class="text-success">✓</td><td class="text-success">✓</td><td class="text-danger">✗</td></tr>
            <tr><td>处理告警（确认/关闭）</td><td class="text-success">✓</td><td class="text-success">✓</td><td class="text-danger">✗</td></tr>
            <tr><td>新增/编辑温区和分组</td><td class="text-success">✓</td><td class="text-danger">✗</td><td class="text-danger">✗</td></tr>
            <tr><td>账号管理</td><td class="text-success">✓</td><td class="text-danger">✗</td><td class="text-danger">✗</td></tr>
            <tr><td>系统设置</td><td class="text-success">✓</td><td class="text-danger">✗</td><td class="text-danger">✗</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('usr-add')?.addEventListener('click', () => {
    promptDialog('新增账号', [
      { key: 'username', label: '用户名', required: true, placeholder: '请输入用户名' },
      { key: 'password', label: '密码', type: 'password', required: true, placeholder: '至少6位' },
      { key: 'role', label: '角色', type: 'select', value: 'operator',
        options: [
          { value: 'admin', label: '管理员' },
          { value: 'operator', label: '操作员' },
          { value: 'viewer', label: '查看员' },
        ]
      }
    ], async (data, close) => {
      if (data.password.length < 6) throw new Error('密码不能少于6位');
      await addUser(data.username, data.password, data.role);
      close();
      renderList();
      toast('账号已创建', 'success');
    });
  });

  renderList();
}

// ── 系统设置 ──

function renderSettings(container) {
  const isAdmin = getSession()?.role === 'admin';

  if (!isAdmin) {
    container.innerHTML = `<div class="no-permission">${svgSettings()}<p>需要管理员权限</p></div>`;
    return;
  }

  const settings = getSettings();

  container.innerHTML = `
    <div class="page-header">
      <h2 class="page-title">系统设置</h2>
    </div>
    <div class="card" style="max-width:680px">
      <div class="card-header"><span class="card-title">基础配置</span></div>
      <div class="card-body">
        <div class="form-group">
          <label>公司/机构名称</label>
          <input type="text" id="st-company" value="${settings.companyName||''}" placeholder="公司名称">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>告警记录保留天数</label>
            <input type="number" id="st-alarm-days" value="${settings.alarmRetainDays||90}" min="7" max="365">
          </div>
          <div class="form-group">
            <label>采集超时阈值（分钟）</label>
            <input type="number" id="st-timeout" value="${settings.readingTimeoutMinutes||60}" min="5">
            <div class="form-hint">超过此时间未录入读数视为采集超时</div>
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>温度单位</label>
            <select id="st-unit">
              <option value="C" ${settings.tempUnit!=='F'?'selected':''}>摄氏度 (℃)</option>
              <option value="F" ${settings.tempUnit==='F'?'selected':''}>华氏度 (℉)</option>
            </select>
          </div>
          <div class="form-group">
            <label>时间格式</label>
            <select id="st-time-fmt">
              <option value="24h" ${settings.timeFormat!=='12h'?'selected':''}>24小时制</option>
              <option value="12h" ${settings.timeFormat==='12h'?'selected':''}>12小时制</option>
            </select>
          </div>
        </div>
        <div style="margin-top:16px">
          <button class="btn btn-primary" id="st-save">保存设置</button>
        </div>
      </div>
    </div>

    <div class="card" style="max-width:680px;margin-top:16px">
      <div class="card-header"><span class="card-title">数据管理</span></div>
      <div class="card-body">
        <div class="setting-row">
          <div>
            <div class="setting-label">导出全部配置</div>
            <div class="setting-desc">将温区、分组、告警、日志和系统设置全部导出为 JSON 文件</div>
          </div>
          <button class="btn btn-outline btn-sm" id="st-export-all">${svgExport()} 导出</button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">导入配置</div>
            <div class="setting-desc">从 JSON 文件中恢复配置，将覆盖当前所有数据</div>
          </div>
          <button class="btn btn-outline btn-sm" id="st-import-all">${svgImport()} 导入</button>
        </div>
        <div class="setting-row">
          <div>
            <div class="setting-label">载入初始业务数据</div>
            <div class="setting-desc">将写入预置的温区、分组、告警和日志数据，用于系统功能验证（若温区已存在则不重复写入）</div>
          </div>
          <button class="btn btn-outline btn-sm" id="st-seed-btn">载入数据</button>
        </div>
        <input type="file" id="st-import-file" accept=".json" style="display:none">
      </div>
    </div>

    <div class="card" style="max-width:680px;margin-top:16px">
      <div class="card-header"><span class="card-title">关于</span></div>
      <div class="card-body">
        <div style="color:var(--text-secondary);font-size:13px;line-height:1.8">
          <div><strong style="color:var(--text-primary)">冷库多温区协同控制管理平台</strong></div>
          <div>版本 1.0.0</div>
          <div style="margin-top:8px;color:var(--text-muted)">面向冷链物流企业，用于实现冷库多温区温度监控与协同控制的桌面管理系统。</div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('st-save')?.addEventListener('click', () => {
    const companyName = document.getElementById('st-company').value.trim();
    const alarmRetainDays = parseInt(document.getElementById('st-alarm-days').value) || 90;
    const readingTimeoutMinutes = parseInt(document.getElementById('st-timeout').value) || 60;
    const tempUnit = document.getElementById('st-unit').value;
    const timeFormat = document.getElementById('st-time-fmt').value;

    saveSettings({ companyName, alarmRetainDays, readingTimeoutMinutes, tempUnit, timeFormat });
    toast('设置已保存', 'success');
  });

  document.getElementById('st-export-all')?.addEventListener('click', () => {
    downloadFile(exportAll(), `冷库平台配置_${fmtTime(Date.now(),'date')}.json`);
    toast('导出成功', 'success');
  });

  document.getElementById('st-import-all')?.addEventListener('click', () => {
    document.getElementById('st-import-file').click();
  });

  document.getElementById('st-import-file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = ev => {
      confirmDialog('导入将覆盖当前所有配置数据，确认继续？', () => {
        try {
          importAll(ev.target.result);
          loadAll();
          toast('导入成功，请刷新页面', 'success');
          setTimeout(() => location.reload(), 1500);
        } catch (e) {
          toast(e.message, 'error');
        }
      });
    };
    reader.readAsText(file);
    e.target.value = '';
  });

  document.getElementById('st-seed-btn')?.addEventListener('click', () => {
    confirmDialog('确认载入预置业务数据？若温区已存在将跳过写入，不影响已有配置。', () => {
      seedInitialData(getSession()?.userId);
      loadAll();
      toast('初始数据已载入，正在刷新...', 'success');
      setTimeout(() => location.reload(), 1200);
    });
  });
}

// ── 顶栏告警数更新 ──
function updateHeaderAlarmCount() {
  refreshAlarmCount();
  const el = document.getElementById('header-alarm-count');
  if (el) {
    el.textContent = state.activeAlarmCount;
    el.style.display = state.activeAlarmCount > 0 ? '' : 'none';
  }
}

// 外部路由引用，由 app.js 注入
let navigateTo = () => {};

function setNavigate(fn) {
  navigateTo = fn;
}

export {
  renderDashboard, renderZones, renderGroups, renderAlarms,
  renderLogs, renderUsers, renderSettings,
  updateHeaderAlarmCount, toast,
  svgMenu, svgZone, svgGroup, svgAlarm, svgLog, svgUser, svgSettings, svgChart, svgSnow,
  setNavigate,
};
