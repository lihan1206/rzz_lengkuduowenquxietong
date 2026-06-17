import { KEYS, load, save, genId, fmtTime, appendReading, getReadings } from './storage.js';
import { getSession } from './security.js';

// ── 全局状态对象，所有页面共享这一份
const state = {
  zones: [],
  groups: [],
  alarms: [],
  logs: [],
  settings: {},
  // 当前激活的告警数量，顶栏需要显示
  activeAlarmCount: 0,
};

function loadAll() {
  state.zones = load(KEYS.zones) || [];
  state.groups = load(KEYS.groups) || [];
  state.alarms = load(KEYS.alarms) || [];
  state.logs = load(KEYS.logs) || [];
  state.settings = load(KEYS.settings) || {};
  refreshAlarmCount();
}

function refreshAlarmCount() {
  state.activeAlarmCount = state.alarms.filter(a => a.status === 'active').length;
}

// ── 日志写入，所有关键操作都调这个
function writeLog(module, action, detail = '') {
  const session = getSession();
  const entry = {
    id: genId('log'),
    ts: Date.now(),
    user: session?.username || '系统',
    module,
    action,
    detail,
  };
  state.logs.unshift(entry);
  // 日志不限制数量，但 localStorage 有上限，这里控制在 5000 条
  if (state.logs.length > 5000) state.logs = state.logs.slice(0, 5000);
  save(KEYS.logs, state.logs);
  return entry;
}

// ── 温区 CRUD ──

function getZones() { return state.zones; }

function getZoneById(id) { return state.zones.find(z => z.id === id); }

function addZone(data) {
  const zone = {
    id: genId('zone'),
    code: data.code || '',
    name: data.name,
    type: data.type,           // cold | freeze | constant
    targetTemp: data.targetTemp,
    deviation: data.deviation,
    targetHumi: data.targetHumi ?? null,
    priority: data.priority ?? 5,
    groupId: data.groupId || null,
    currentTemp: null,
    currentHumi: null,
    deviceStatus: 'idle',      // idle | running | fault | offline
    controlMode: data.controlMode || 'manual',
    enabled: true,
    remark: data.remark || '',
    createdAt: Date.now(),
    lastReadAt: null,
  };
  state.zones.push(zone);
  save(KEYS.zones, state.zones);
  writeLog('温区', '新增温区', `${zone.name}(${zone.id})`);
  return zone;
}

function updateZone(id, data) {
  const zone = state.zones.find(z => z.id === id);
  if (!zone) return;
  const updatable = [
    'code','name','type','targetTemp','deviation','targetHumi',
    'priority','groupId','deviceStatus','controlMode','remark','enabled'
  ];
  updatable.forEach(k => { if (data[k] !== undefined) zone[k] = data[k]; });
  save(KEYS.zones, state.zones);
  writeLog('温区', '编辑温区', `${zone.name}`);
}

function deleteZone(id) {
  const zone = state.zones.find(z => z.id === id);
  if (!zone) return;
  state.zones = state.zones.filter(z => z.id !== id);
  // 从分组中也要移除
  state.groups.forEach(g => {
    g.memberIds = (g.memberIds || []).filter(mid => mid !== id);
  });
  save(KEYS.zones, state.zones);
  save(KEYS.groups, state.groups);
  writeLog('温区', '删除温区', `${zone.name}`);
}

// 录入读数 — 核心业务逻辑
// 读数录入后系统自动判断是否需要告警/恢复
function submitReading(zoneId, temp, humi) {
  const zone = state.zones.find(z => z.id === zoneId);
  if (!zone) return;

  zone.currentTemp = temp;
  zone.currentHumi = humi;
  zone.lastReadAt = Date.now();

  // 判断温度偏差
  const diff = Math.abs(temp - zone.targetTemp);
  const isOver = diff > zone.deviation;

  // 检查是否已有该温区的活跃温度告警
  const existingAlarm = state.alarms.find(
    a => a.zoneId === zoneId && a.type === 'temp_exceed' && a.status === 'active'
  );

  if (isOver && !existingAlarm) {
    // 新建告警
    triggerAlarm(zoneId, 'temp_exceed', diff > zone.deviation * 2 ? 'critical' : 'warn',
      `温度 ${temp}℃，目标 ${zone.targetTemp}℃，偏差 ${diff.toFixed(1)}℃ 超出允许范围 ±${zone.deviation}℃`);
  } else if (!isOver && existingAlarm) {
    // 温度恢复，关闭告警
    existingAlarm.status = 'recovered';
    existingAlarm.closedAt = Date.now();
    existingAlarm.note = `读数恢复至 ${temp}℃`;
    save(KEYS.alarms, state.alarms);
    refreshAlarmCount();
  }

  // 自动模式下，同步更新协同控制状态
  if (zone.controlMode === 'auto' && isOver) {
    applyCoopControl(zone);
  }

  appendReading(zoneId, temp, humi ?? null);
  save(KEYS.zones, state.zones);
  writeLog('温区', '录入读数', `${zone.name} 温度 ${temp}℃${humi != null ? ' 湿度 '+humi+'%' : ''}`);
}

// 协同控制建议计算
// 返回该温区当前应该做什么操作
function calcSuggestion(zone) {
  if (zone.currentTemp == null) return null;
  if (!zone.enabled) return null;

  const diff = zone.currentTemp - zone.targetTemp;
  if (Math.abs(diff) <= zone.deviation) return null;  // 在允许范围内

  const group = zone.groupId ? state.groups.find(g => g.id === zone.groupId) : null;

  if (diff > 0) {
    // 温度偏高，需要制冷
    if (group) {
      // 检查同组正在运行的数量
      const runningInGroup = state.zones.filter(
        z => z.groupId === zone.groupId && z.deviceStatus === 'running'
      ).length;
      const concurrLimit = group.concurrLimit || 999;
      if (runningInGroup >= concurrLimit) {
        return { action: 'queue', msg: `等待制冷（组内已有 ${runningInGroup} 台运行，上限 ${concurrLimit}）` };
      }
    }
    return { action: 'cool', msg: `建议启动制冷（当前 ${zone.currentTemp}℃，目标 ${zone.targetTemp}℃，偏高 ${diff.toFixed(1)}℃）` };
  } else {
    return { action: 'stop', msg: `建议停止制冷（当前 ${zone.currentTemp}℃，目标 ${zone.targetTemp}℃，偏低 ${Math.abs(diff).toFixed(1)}℃）` };
  }
}

// 自动模式下应用协同控制
function applyCoopControl(zone) {
  const suggestion = calcSuggestion(zone);
  if (!suggestion) return;
  if (suggestion.action === 'cool') {
    zone.deviceStatus = 'running';
    writeLog('协同控制', '自动启动制冷', `${zone.name}: ${suggestion.msg}`);
  } else if (suggestion.action === 'stop') {
    zone.deviceStatus = 'idle';
    writeLog('协同控制', '自动停止制冷', `${zone.name}: ${suggestion.msg}`);
  }
  save(KEYS.zones, state.zones);
}

// 手动控制设备
function setDeviceStatus(zoneId, status) {
  const zone = state.zones.find(z => z.id === zoneId);
  if (!zone) return;
  zone.deviceStatus = status;
  save(KEYS.zones, state.zones);
  writeLog('控制', '手动控制', `${zone.name} 设备状态设为 ${status}`);
}

// ── 分组 CRUD ──

function getGroups() { return state.groups; }

function addGroup(data) {
  const group = {
    id: genId('grp'),
    name: data.name,
    concurrLimit: data.concurrLimit || 2,
    loadBalance: data.loadBalance !== false,
    priority: data.priority || 5,
    memberIds: data.memberIds || [],
    createdAt: Date.now(),
    remark: data.remark || '',
  };
  state.groups.push(group);
  save(KEYS.groups, state.groups);
  writeLog('分组', '新增分组', group.name);
  return group;
}

function updateGroup(id, data) {
  const g = state.groups.find(g => g.id === id);
  if (!g) return;
  ['name','concurrLimit','loadBalance','priority','memberIds','remark'].forEach(k => {
    if (data[k] !== undefined) g[k] = data[k];
  });
  save(KEYS.groups, state.groups);
  writeLog('分组', '编辑分组', g.name);
}

function deleteGroup(id) {
  const g = state.groups.find(g => g.id === id);
  if (!g) return;
  // 清除成员温区的分组关联
  state.zones.forEach(z => { if (z.groupId === id) z.groupId = null; });
  state.groups = state.groups.filter(g => g.id !== id);
  save(KEYS.groups, state.groups);
  save(KEYS.zones, state.zones);
  writeLog('分组', '删除分组', g.name);
}

// 分组联动操作
function groupBatchControl(groupId, action) {
  const g = state.groups.find(g => g.id === groupId);
  if (!g) return;
  const members = state.zones.filter(z => g.memberIds.includes(z.id));

  if (action === 'cool_all') {
    // 按并发上限和优先级排序启动
    const sorted = [...members].sort((a, b) => a.priority - b.priority);
    sorted.forEach((zone, i) => {
      if (i < g.concurrLimit) {
        zone.deviceStatus = 'running';
      } else {
        // 超出并发上限的进入等待
      }
    });
    writeLog('协同控制', '组联动启动制冷', `${g.name} 启动 ${Math.min(members.length, g.concurrLimit)} 台`);
  } else if (action === 'stop_all') {
    members.forEach(z => { z.deviceStatus = 'idle'; });
    writeLog('协同控制', '组联动停止制冷', g.name);
  }

  save(KEYS.zones, state.zones);
}

// ── 告警 ──

function getAlarms() { return state.alarms; }

function triggerAlarm(zoneId, type, level, description) {
  const alarm = {
    id: genId('alm'),
    zoneId,
    type,        // temp_exceed | humi_abnormal | device_fault | read_timeout | group_congestion
    level,       // critical | warn | info
    description,
    status: 'active',
    createdAt: Date.now(),
    confirmedAt: null,
    closedAt: null,
    note: '',
  };
  state.alarms.unshift(alarm);

  // 告警保留规则
  const retainDays = state.settings.alarmRetainDays || 90;
  const cutoff = Date.now() - retainDays * 24 * 3600 * 1000;
  state.alarms = state.alarms.filter(a => a.status === 'active' || a.createdAt > cutoff);

  save(KEYS.alarms, state.alarms);
  refreshAlarmCount();
  writeLog('告警', '触发告警', description);
  return alarm;
}

function confirmAlarm(id, note = '') {
  const a = state.alarms.find(a => a.id === id);
  if (!a) return;
  a.status = 'confirmed';
  a.confirmedAt = Date.now();
  a.note = note;
  save(KEYS.alarms, state.alarms);
  refreshAlarmCount();
  writeLog('告警', '确认告警', a.description);
}

function closeAlarm(id, note = '') {
  const a = state.alarms.find(a => a.id === id);
  if (!a) return;
  a.status = 'closed';
  a.closedAt = Date.now();
  if (note) a.note = note;
  save(KEYS.alarms, state.alarms);
  refreshAlarmCount();
  writeLog('告警', '关闭告警', a.description);
}

// 手动触发设备故障告警
function triggerFaultAlarm(zoneId, description) {
  triggerAlarm(zoneId, 'device_fault', 'critical', description);
}

// ── 日志 ──

function getLogs() { return state.logs; }

// ── 系统设置 ──

function getSettings() { return state.settings; }

function saveSettings(data) {
  Object.assign(state.settings, data);
  save(KEYS.settings, state.settings);
  writeLog('系统', '修改系统设置', JSON.stringify(data));
}

export {
  state, loadAll, writeLog, refreshAlarmCount,
  getZones, getZoneById, addZone, updateZone, deleteZone,
  submitReading, calcSuggestion, setDeviceStatus,
  getGroups, addGroup, updateGroup, deleteGroup, groupBatchControl,
  getAlarms, triggerAlarm, confirmAlarm, closeAlarm, triggerFaultAlarm,
  getLogs, getSettings, saveSettings,
  getReadings,
};
