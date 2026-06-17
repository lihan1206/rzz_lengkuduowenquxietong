// localStorage 的键名集中管理，避免分散写字符串
const KEYS = {
  users: 'lk_users',
  session: 'lk_session',
  zones: 'lk_zones',
  groups: 'lk_groups',
  alarms: 'lk_alarms',
  logs: 'lk_logs',
  settings: 'lk_settings',
  readings: 'lk_readings',  // 温度历史读数
};

function load(key) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

function save(key, data) {
  localStorage.setItem(key, JSON.stringify(data));
}

function remove(key) {
  localStorage.removeItem(key);
}

// 生成唯一ID，前缀 + 时间戳 + 随机数
function genId(prefix = 'id') {
  return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// 格式化时间
function fmtTime(ts, mode = 'datetime') {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  if (mode === 'date') return date;
  if (mode === 'time') return time;
  return `${date} ${time}`;
}

// 把整个业务数据导出为 JSON 字符串
function exportAll() {
  const settings = load(KEYS.settings) || {};
  const zones = load(KEYS.zones) || [];
  const groups = load(KEYS.groups) || [];
  const alarms = load(KEYS.alarms) || [];
  const logs = load(KEYS.logs) || [];
  // readings 可能很大，按需包含
  const readings = load(KEYS.readings) || {};

  const payload = {
    exportTime: new Date().toISOString(),
    version: '1.0',
    settings,
    zones,
    groups,
    alarms,
    logs,
    readings,
  };
  return JSON.stringify(payload, null, 2);
}

// 导入数据，覆盖当前存储
function importAll(jsonStr) {
  let payload;
  try {
    payload = JSON.parse(jsonStr);
  } catch {
    throw new Error('文件格式不正确');
  }
  if (!payload.version || !Array.isArray(payload.zones)) {
    throw new Error('数据结构不匹配，请确认导入文件来源');
  }
  if (payload.settings) save(KEYS.settings, payload.settings);
  if (payload.zones) save(KEYS.zones, payload.zones);
  if (payload.groups) save(KEYS.groups, payload.groups);
  if (payload.alarms) save(KEYS.alarms, payload.alarms);
  if (payload.logs) save(KEYS.logs, payload.logs);
  if (payload.readings) save(KEYS.readings, payload.readings);
}

// 历史读数追加，readings 结构: { zoneId: [{ts, temp, humi}] }
// 只保留最近 7 天的读数，防止 localStorage 撑爆
function appendReading(zoneId, temp, humi) {
  const readings = load(KEYS.readings) || {};
  if (!readings[zoneId]) readings[zoneId] = [];

  const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
  readings[zoneId] = readings[zoneId].filter(r => r.ts > cutoff);
  readings[zoneId].push({ ts: Date.now(), temp, humi });

  save(KEYS.readings, readings);
}

function getReadings(zoneId) {
  const readings = load(KEYS.readings) || {};
  return readings[zoneId] || [];
}

// 只导出日志部分，用于日志页导出
function exportLogs(filtered) {
  return JSON.stringify(filtered, null, 2);
}

// 只导出告警部分
function exportAlarms(filtered) {
  return JSON.stringify(filtered, null, 2);
}

// 触发浏览器下载
function downloadFile(content, filename) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export {
  KEYS, load, save, remove, genId, fmtTime,
  exportAll, importAll, appendReading, getReadings,
  exportLogs, exportAlarms, downloadFile,
};
