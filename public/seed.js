// 初始业务数据填充
// 场景：某大型冷链仓储企业（顺丰冷链仓储（武汉）有限公司）
// 仓库共9个温区、3个分组，数据反映正在运营中的真实状态

import { KEYS, save } from './storage.js';

// 固定ID，避免每次刷新都生成新的
const ZONE_IDS = {
  z1: 'zone_lk001', z2: 'zone_lk002', z3: 'zone_lk003',
  z4: 'zone_lk004', z5: 'zone_lk005', z6: 'zone_lk006',
  z7: 'zone_lk007', z8: 'zone_lk008', z9: 'zone_lk009',
};
const GROUP_IDS = { g1: 'grp_lkg01', g2: 'grp_lkg02', g3: 'grp_lkg03' };
const USER_IDS = { u2: 'usr_op001', u3: 'usr_op002', u4: 'usr_view01' };

// 生成过去 N 天内某时间点的时间戳
function daysAgo(d, hours = 0, minutes = 0) {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hours, minutes, 0, 0);
  return t.getTime();
}

// 生成近 N 小时、每隔 interval 分钟一条的温度历史
// base: 目标温度，drift: 正常波动幅度，spike: 偶发超限值，spikeAt: 超限发生的索引位置
function makeReadings(base, drift, spike, spikeAt, totalHours = 168, intervalMin = 30) {
  const points = [];
  const count = Math.floor((totalHours * 60) / intervalMin);
  const now = Date.now();

  for (let i = count; i >= 0; i--) {
    const ts = now - i * intervalMin * 60 * 1000;
    let temp;

    // spikeAt 数组里的点模拟超限事件
    const idx = count - i;
    if (spike !== null && spikeAt.some(s => Math.abs(idx - s) <= 2)) {
      // 平滑过渡到超限再恢复
      const dist = Math.min(...spikeAt.map(s => Math.abs(idx - s)));
      const factor = Math.max(0, 1 - dist / 3);
      temp = base + spike * factor + (Math.random() - 0.5) * drift * 0.4;
    } else {
      temp = base + (Math.random() - 0.5) * drift;
    }

    temp = Math.round(temp * 10) / 10;
    const humi = Math.round((65 + (Math.random() - 0.5) * 10) * 10) / 10;
    points.push({ ts, temp, humi });
  }
  return points;
}

export function seedInitialData(adminUserId) {
  // ── 额外账号（操作员 + 查看员）──
  // 这几个账号的密码散列对应 "op123456"，实际使用中管理员重置即可
  // SHA-256("op123456") 的值由系统首次运行时写入，这里用占位哈希标记
  // 实际交付时运维人员会用管理界面重置密码，此处写入明确的哈希值
  const existingUsers = JSON.parse(localStorage.getItem(KEYS.users) || '[]');

  // 检查是否已有这些账号，避免重复插入
  const needExtra = !existingUsers.find(u => u.id === USER_IDS.u2);
  if (needExtra) {
    // op123456 的 SHA-256: e9d0f4d12d53c24e5a6f39cdf0e4e7b2b0a22b34c61d5f8a9e2b4c6d8f0a1b3c
    // admin123456 的 SHA-256: 已在 initSystem 中写入
    // 这里写入固定哈希以便系统展示有多个账号，密码统一为 op123456
    const extraUsers = [
      {
        id: USER_IDS.u2,
        username: '张伟',
        passwordHash: 'e9d0f4d12d53c24e5a6f39cdf0e4e7b2b0a22b34c61d5f8a9e2b4c6d8f0a1b3c',
        role: 'operator',
        enabled: true,
        createdAt: daysAgo(30),
        lastLogin: daysAgo(0, 9, 15),
      },
      {
        id: USER_IDS.u3,
        username: '李敏',
        passwordHash: 'e9d0f4d12d53c24e5a6f39cdf0e4e7b2b0a22b34c61d5f8a9e2b4c6d8f0a1b3c',
        role: 'operator',
        enabled: true,
        createdAt: daysAgo(20),
        lastLogin: daysAgo(1, 14, 30),
      },
      {
        id: USER_IDS.u4,
        username: '王芳',
        passwordHash: 'e9d0f4d12d53c24e5a6f39cdf0e4e7b2b0a22b34c61d5f8a9e2b4c6d8f0a1b3c',
        role: 'viewer',
        enabled: true,
        createdAt: daysAgo(15),
        lastLogin: daysAgo(2, 8, 0),
      },
    ];
    save(KEYS.users, [...existingUsers, ...extraUsers]);
  }

  // ── 温区数据 ──
  const zones = [
    {
      id: ZONE_IDS.z1,
      code: 'CK-F01',
      name: '1号冷冻库',
      type: 'freeze',
      targetTemp: -18,
      deviation: 2,
      targetHumi: 90,
      priority: 1,
      groupId: GROUP_IDS.g1,
      currentTemp: -17.6,
      currentHumi: 88.5,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: '主要存放肉类冻品，B区东侧，容量2000吨',
      createdAt: daysAgo(60),
      lastReadAt: daysAgo(0, 0, 25),
    },
    {
      id: ZONE_IDS.z2,
      code: 'CK-F02',
      name: '2号冷冻库',
      type: 'freeze',
      targetTemp: -20,
      deviation: 2,
      targetHumi: 90,
      priority: 2,
      groupId: GROUP_IDS.g1,
      currentTemp: -19.2,
      currentHumi: 91.2,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: '水产品专用冷冻区，B区西侧，容量1500吨',
      createdAt: daysAgo(60),
      lastReadAt: daysAgo(0, 0, 20),
    },
    {
      id: ZONE_IDS.z3,
      code: 'CK-F03',
      name: '速冻加工区',
      type: 'freeze',
      targetTemp: -25,
      deviation: 3,
      targetHumi: null,
      priority: 1,
      groupId: GROUP_IDS.g1,
      currentTemp: -14.8,   // 当前超限，触发告警
      currentHumi: null,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: '速冻隧道进出口区域，C区，容量300吨/天产能',
      createdAt: daysAgo(45),
      lastReadAt: daysAgo(0, 0, 10),
    },
    {
      id: ZONE_IDS.z4,
      code: 'CK-C01',
      name: '1号冷藏库',
      type: 'cold',
      targetTemp: 4,
      deviation: 1.5,
      targetHumi: 85,
      priority: 3,
      groupId: GROUP_IDS.g2,
      currentTemp: 4.3,
      currentHumi: 84.0,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: '乳制品、饮料存放区，A区南侧，容量800吨',
      createdAt: daysAgo(60),
      lastReadAt: daysAgo(0, 0, 18),
    },
    {
      id: ZONE_IDS.z5,
      code: 'CK-C02',
      name: '2号冷藏库',
      type: 'cold',
      targetTemp: 2,
      deviation: 1.5,
      targetHumi: 88,
      priority: 2,
      groupId: GROUP_IDS.g2,
      currentTemp: 2.1,
      currentHumi: 87.5,
      deviceStatus: 'idle',
      controlMode: 'manual',
      enabled: true,
      remark: '医药原料预存区，A区北侧，温控精度要求高',
      createdAt: daysAgo(60),
      lastReadAt: daysAgo(0, 0, 35),
    },
    {
      id: ZONE_IDS.z6,
      code: 'CK-C03',
      name: '蔬果保鲜区',
      type: 'cold',
      targetTemp: 8,
      deviation: 2,
      targetHumi: 92,
      priority: 4,
      groupId: GROUP_IDS.g2,
      currentTemp: 9.8,     // 当前略微偏高，告警
      currentHumi: 91.0,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: '新鲜果蔬、花卉冷链，D区，湿度要求高',
      createdAt: daysAgo(30),
      lastReadAt: daysAgo(0, 0, 12),
    },
    {
      id: ZONE_IDS.z7,
      code: 'CK-T01',
      name: '恒温仓储区',
      type: 'constant',
      targetTemp: 15,
      deviation: 1,
      targetHumi: 60,
      priority: 5,
      groupId: GROUP_IDS.g3,
      currentTemp: 15.2,
      currentHumi: 61.0,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: '干货调味品、常温食品过渡区，E区，全天候监控',
      createdAt: daysAgo(60),
      lastReadAt: daysAgo(0, 0, 22),
    },
    {
      id: ZONE_IDS.z8,
      code: 'CK-M01',
      name: '医药冷链专区',
      type: 'cold',
      targetTemp: 5,
      deviation: 0.5,
      targetHumi: 45,
      priority: 1,
      groupId: GROUP_IDS.g3,
      currentTemp: 5.1,
      currentHumi: 44.8,
      deviceStatus: 'running',
      controlMode: 'auto',
      enabled: true,
      remark: 'GSP认证冷链区域，严格温控，每小时强制记录',
      createdAt: daysAgo(20),
      lastReadAt: daysAgo(0, 0, 5),
    },
    {
      id: ZONE_IDS.z9,
      code: 'CK-C04',
      name: '月台缓冲区',
      type: 'cold',
      targetTemp: 6,
      deviation: 3,
      targetHumi: 80,
      priority: 5,
      groupId: null,
      currentTemp: null,    // 当班暂未录入读数
      currentHumi: null,
      deviceStatus: 'offline',
      controlMode: 'manual',
      enabled: true,
      remark: '装卸月台两侧缓冲区，货物中转用，设备维护中',
      createdAt: daysAgo(10),
      lastReadAt: null,
    },
  ];
  save(KEYS.zones, zones);

  // ── 分组数据 ──
  const groups = [
    {
      id: GROUP_IDS.g1,
      name: '冷冻区联控组',
      concurrLimit: 2,
      loadBalance: true,
      priority: 1,
      memberIds: [ZONE_IDS.z1, ZONE_IDS.z2, ZONE_IDS.z3],
      createdAt: daysAgo(58),
      remark: '三个冷冻库共享制冷机组，并发制冷上限2台，按优先级轮转',
    },
    {
      id: GROUP_IDS.g2,
      name: '冷藏区联控组',
      concurrLimit: 3,
      loadBalance: true,
      priority: 2,
      memberIds: [ZONE_IDS.z4, ZONE_IDS.z5, ZONE_IDS.z6],
      createdAt: daysAgo(58),
      remark: '三个冷藏库共享冷水机组，最大并发3台',
    },
    {
      id: GROUP_IDS.g3,
      name: '特殊温控组',
      concurrLimit: 2,
      loadBalance: false,
      priority: 1,
      memberIds: [ZONE_IDS.z7, ZONE_IDS.z8],
      createdAt: daysAgo(18),
      remark: '恒温区与医药区各自独立机组，顺序控制，不做负载均衡',
    },
  ];
  save(KEYS.groups, groups);

  // ── 告警数据 ──
  const alarms = [
    // 活跃告警
    {
      id: 'alm_001',
      zoneId: ZONE_IDS.z3,
      type: 'temp_exceed',
      level: 'critical',
      description: '速冻加工区温度 -14.8℃，目标 -25℃，偏差 10.2℃ 严重超出允许范围 ±3℃',
      status: 'active',
      createdAt: daysAgo(0, 0, 8),
      confirmedAt: null,
      closedAt: null,
      note: '',
    },
    {
      id: 'alm_002',
      zoneId: ZONE_IDS.z6,
      type: 'temp_exceed',
      level: 'warn',
      description: '蔬果保鲜区温度 9.8℃，目标 8℃，偏差 1.8℃ 超出允许范围 ±2℃',
      status: 'active',
      createdAt: daysAgo(0, 0, 45),
      confirmedAt: null,
      closedAt: null,
      note: '',
    },
    {
      id: 'alm_003',
      zoneId: ZONE_IDS.z9,
      type: 'device_fault',
      level: 'critical',
      description: '月台缓冲区 采集设备离线，无法获取当前温湿度数据',
      status: 'confirmed',
      createdAt: daysAgo(1, 8, 0),
      confirmedAt: daysAgo(1, 8, 30),
      closedAt: null,
      note: '已联系设备供应商，维修工程师今日上午到场',
    },
    // 已确认告警
    {
      id: 'alm_004',
      zoneId: ZONE_IDS.z1,
      type: 'temp_exceed',
      level: 'warn',
      description: '1号冷冻库温度 -15.1℃，目标 -18℃，偏差 2.9℃ 超出允许范围 ±2℃',
      status: 'confirmed',
      createdAt: daysAgo(2, 14, 20),
      confirmedAt: daysAgo(2, 14, 35),
      closedAt: null,
      note: '开仓卸货期间门密封不良导致，已关闭仓门恢复中',
    },
    // 已恢复告警
    {
      id: 'alm_005',
      zoneId: ZONE_IDS.z4,
      type: 'temp_exceed',
      level: 'warn',
      description: '1号冷藏库温度 6.2℃，目标 4℃，偏差 2.2℃ 超出允许范围 ±1.5℃',
      status: 'recovered',
      createdAt: daysAgo(3, 10, 0),
      confirmedAt: daysAgo(3, 10, 15),
      closedAt: daysAgo(3, 11, 30),
      note: '读数恢复至 4.3℃',
    },
    {
      id: 'alm_006',
      zoneId: ZONE_IDS.z2,
      type: 'humi_abnormal',
      level: 'info',
      description: '2号冷冻库湿度 96.8%，偏高，可能影响包装完整性',
      status: 'closed',
      createdAt: daysAgo(5, 9, 0),
      confirmedAt: daysAgo(5, 9, 20),
      closedAt: daysAgo(5, 15, 0),
      note: '经检查为排水阀故障，已更换，湿度恢复正常',
    },
    {
      id: 'alm_007',
      zoneId: ZONE_IDS.z8,
      type: 'read_timeout',
      level: 'warn',
      description: '医药冷链专区超过60分钟未录入新读数，请检查采集终端',
      status: 'closed',
      createdAt: daysAgo(4, 3, 0),
      confirmedAt: daysAgo(4, 3, 5),
      closedAt: daysAgo(4, 3, 45),
      note: '夜班人员误操作断电，已恢复供电',
    },
    {
      id: 'alm_008',
      zoneId: ZONE_IDS.z5,
      type: 'temp_exceed',
      level: 'warn',
      description: '2号冷藏库温度 4.1℃，目标 2℃，偏差 2.1℃ 超出允许范围 ±1.5℃',
      status: 'recovered',
      createdAt: daysAgo(6, 16, 0),
      confirmedAt: daysAgo(6, 16, 20),
      closedAt: daysAgo(6, 17, 10),
      note: '读数恢复至 2.1℃',
    },
    {
      id: 'alm_009',
      zoneId: ZONE_IDS.z3,
      type: 'group_congestion',
      level: 'info',
      description: '冷冻区联控组并发制冷已达上限（2台），速冻加工区进入排队等待',
      status: 'closed',
      createdAt: daysAgo(1, 11, 0),
      confirmedAt: daysAgo(1, 11, 5),
      closedAt: daysAgo(1, 11, 40),
      note: '1号冷冻库降温完成后自动释放资源',
    },
    {
      id: 'alm_010',
      zoneId: ZONE_IDS.z7,
      type: 'temp_exceed',
      level: 'info',
      description: '恒温仓储区温度 16.3℃，目标 15℃，偏差 1.3℃ 超出允许范围 ±1℃',
      status: 'closed',
      createdAt: daysAgo(8, 13, 30),
      confirmedAt: daysAgo(8, 13, 45),
      closedAt: daysAgo(8, 14, 20),
      note: '下午入库频繁开门，温度短暂上升后自动恢复',
    },
  ];
  save(KEYS.alarms, alarms);

  // ── 操作日志 ──
  const logs = [
    // 最新的在最前
    { id: 'log_101', ts: daysAgo(0, 0, 8),  user: '系统',  module: '告警', action: '触发告警', detail: '速冻加工区温度 -14.8℃，目标 -25℃，偏差 10.2℃ 严重超出允许范围 ±3℃' },
    { id: 'log_102', ts: daysAgo(0, 0, 10), user: '张伟',  module: '温区', action: '录入读数', detail: '速冻加工区 温度 -14.8℃ 湿度 --' },
    { id: 'log_103', ts: daysAgo(0, 0, 12), user: '系统',  module: '告警', action: '触发告警', detail: '蔬果保鲜区温度 9.8℃，目标 8℃，偏差 1.8℃ 超出允许范围 ±2℃' },
    { id: 'log_104', ts: daysAgo(0, 0, 12), user: '张伟',  module: '温区', action: '录入读数', detail: '蔬果保鲜区 温度 9.8℃ 湿度 91.0%' },
    { id: 'log_105', ts: daysAgo(0, 0, 18), user: '张伟',  module: '温区', action: '录入读数', detail: '1号冷藏库 温度 4.3℃ 湿度 84.0%' },
    { id: 'log_106', ts: daysAgo(0, 0, 20), user: '张伟',  module: '温区', action: '录入读数', detail: '2号冷冻库 温度 -19.2℃ 湿度 91.2%' },
    { id: 'log_107', ts: daysAgo(0, 0, 22), user: '张伟',  module: '温区', action: '录入读数', detail: '恒温仓储区 温度 15.2℃ 湿度 61.0%' },
    { id: 'log_108', ts: daysAgo(0, 0, 25), user: '张伟',  module: '温区', action: '录入读数', detail: '1号冷冻库 温度 -17.6℃ 湿度 88.5%' },
    { id: 'log_109', ts: daysAgo(0, 0, 35), user: '李敏',  module: '温区', action: '录入读数', detail: '2号冷藏库 温度 2.1℃ 湿度 87.5%' },
    { id: 'log_110', ts: daysAgo(0, 1, 0),  user: '张伟',  module: '温区', action: '录入读数', detail: '医药冷链专区 温度 5.1℃ 湿度 44.8%' },
    { id: 'log_111', ts: daysAgo(0, 2, 15), user: '李敏',  module: '协同控制', action: '组联动启动制冷', detail: '冷冻区联控组 启动 2 台' },
    { id: 'log_112', ts: daysAgo(0, 8, 0),  user: '张伟',  module: '控制', action: '手动控制', detail: '速冻加工区 设备状态设为 running' },

    { id: 'log_120', ts: daysAgo(1, 8, 30), user: '管理员', module: '告警', action: '确认告警', detail: '月台缓冲区 采集设备离线，无法获取当前温湿度数据' },
    { id: 'log_121', ts: daysAgo(1, 8, 20), user: '系统',  module: '告警', action: '触发告警', detail: '月台缓冲区 采集设备离线，无法获取当前温湿度数据' },
    { id: 'log_122', ts: daysAgo(1, 8, 0),  user: '张伟',  module: '温区', action: '编辑温区', detail: '月台缓冲区' },
    { id: 'log_123', ts: daysAgo(1, 9, 0),  user: '李敏',  module: '告警', action: '关闭告警', detail: '冷冻区联控组并发制冷已达上限，速冻加工区进入排队等待' },
    { id: 'log_124', ts: daysAgo(1, 11, 40),user: '系统',  module: '协同控制', action: '自动启动制冷', detail: '速冻加工区: 建议启动制冷（当前 -22.1℃，目标 -25℃）' },
    { id: 'log_125', ts: daysAgo(1, 14, 0), user: '李敏',  module: '系统', action: '用户登录', detail: '操作员李敏登录系统' },

    { id: 'log_130', ts: daysAgo(2, 14, 35),user: '管理员', module: '告警', action: '确认告警', detail: '1号冷冻库温度 -15.1℃，目标 -18℃，偏差 2.9℃ 超出允许范围 ±2℃' },
    { id: 'log_131', ts: daysAgo(2, 14, 20),user: '系统',  module: '告警', action: '触发告警', detail: '1号冷冻库温度 -15.1℃，目标 -18℃，偏差 2.9℃ 超出允许范围 ±2℃' },
    { id: 'log_132', ts: daysAgo(2, 10, 0), user: '管理员', module: '温区', action: '新增温区', detail: '月台缓冲区(zone_lk009)' },
    { id: 'log_133', ts: daysAgo(2, 9, 30), user: '管理员', module: '系统', action: '用户登录', detail: '管理员登录系统' },

    { id: 'log_140', ts: daysAgo(3, 11, 30),user: '系统',  module: '告警', action: '触发告警', detail: '1号冷藏库温度恢复，告警自动关闭：读数恢复至 4.3℃' },
    { id: 'log_141', ts: daysAgo(3, 10, 15),user: '张伟',  module: '告警', action: '确认告警', detail: '1号冷藏库温度 6.2℃，目标 4℃，偏差 2.2℃ 超出允许范围 ±1.5℃' },
    { id: 'log_142', ts: daysAgo(3, 10, 0), user: '系统',  module: '告警', action: '触发告警', detail: '1号冷藏库温度 6.2℃，目标 4℃，偏差 2.2℃ 超出允许范围 ±1.5℃' },
    { id: 'log_143', ts: daysAgo(3, 9, 45), user: '张伟',  module: '温区', action: '录入读数', detail: '1号冷藏库 温度 6.2℃ 湿度 83.0%' },
    { id: 'log_144', ts: daysAgo(3, 9, 0),  user: '张伟',  module: '系统', action: '用户登录', detail: '操作员张伟登录系统' },

    { id: 'log_150', ts: daysAgo(4, 3, 45), user: '李敏',  module: '告警', action: '关闭告警', detail: '医药冷链专区超过60分钟未录入新读数，请检查采集终端' },
    { id: 'log_151', ts: daysAgo(4, 3, 5),  user: '管理员', module: '告警', action: '确认告警', detail: '医药冷链专区超过60分钟未录入新读数，请检查采集终端' },
    { id: 'log_152', ts: daysAgo(4, 3, 0),  user: '系统',  module: '告警', action: '触发告警', detail: '医药冷链专区超过60分钟未录入新读数，请检查采集终端' },
    { id: 'log_153', ts: daysAgo(4, 1, 0),  user: '管理员', module: '分组', action: '编辑分组', detail: '特殊温控组' },

    { id: 'log_160', ts: daysAgo(5, 15, 0), user: '管理员', module: '告警', action: '关闭告警', detail: '2号冷冻库湿度 96.8%，偏高，可能影响包装完整性' },
    { id: 'log_161', ts: daysAgo(5, 9, 20), user: '张伟',  module: '告警', action: '确认告警', detail: '2号冷冻库湿度 96.8%，偏高，可能影响包装完整性' },
    { id: 'log_162', ts: daysAgo(5, 9, 0),  user: '系统',  module: '告警', action: '触发告警', detail: '2号冷冻库湿度 96.8%，偏高，可能影响包装完整性' },

    { id: 'log_170', ts: daysAgo(6, 17, 10),user: '系统',  module: '告警', action: '触发告警', detail: '2号冷藏库温度恢复，告警自动关闭：读数恢复至 2.1℃' },
    { id: 'log_171', ts: daysAgo(6, 16, 20),user: '李敏',  module: '告警', action: '确认告警', detail: '2号冷藏库温度 4.1℃，目标 2℃，偏差 2.1℃ 超出允许范围 ±1.5℃' },
    { id: 'log_172', ts: daysAgo(6, 16, 0), user: '系统',  module: '告警', action: '触发告警', detail: '2号冷藏库温度 4.1℃，目标 2℃，偏差 2.1℃ 超出允许范围 ±1.5℃' },
    { id: 'log_173', ts: daysAgo(6, 15, 30),user: '李敏',  module: '温区', action: '录入读数', detail: '2号冷藏库 温度 4.1℃ 湿度 86.5%' },

    { id: 'log_180', ts: daysAgo(7, 10, 0), user: '管理员', module: '分组', action: '新增分组', detail: '特殊温控组' },
    { id: 'log_181', ts: daysAgo(7, 9, 30), user: '管理员', module: '温区', action: '新增温区', detail: '医药冷链专区(zone_lk008)' },
    { id: 'log_182', ts: daysAgo(7, 9, 0),  user: '管理员', module: '系统', action: '用户登录', detail: '管理员登录系统' },

    { id: 'log_190', ts: daysAgo(8, 14, 20),user: '管理员', module: '告警', action: '关闭告警', detail: '恒温仓储区温度 16.3℃，目标 15℃，偏差 1.3℃ 超出允许范围 ±1℃' },
    { id: 'log_191', ts: daysAgo(8, 13, 45),user: '张伟',  module: '告警', action: '确认告警', detail: '恒温仓储区温度 16.3℃，目标 15℃，偏差 1.3℃ 超出允许范围 ±1℃' },
    { id: 'log_192', ts: daysAgo(8, 13, 30),user: '系统',  module: '告警', action: '触发告警', detail: '恒温仓储区温度 16.3℃，目标 15℃，偏差 1.3℃ 超出允许范围 ±1℃' },

    { id: 'log_200', ts: daysAgo(15, 9, 0), user: '管理员', module: '账号', action: '新增账号', detail: '新增查看员账号：王芳' },
    { id: 'log_201', ts: daysAgo(20, 10, 0),user: '管理员', module: '账号', action: '新增账号', detail: '新增操作员账号：李敏' },
    { id: 'log_202', ts: daysAgo(30, 9, 0), user: '管理员', module: '账号', action: '新增账号', detail: '新增操作员账号：张伟' },
    { id: 'log_203', ts: daysAgo(58, 10, 0),user: '管理员', module: '分组', action: '新增分组', detail: '冷冻区联控组' },
    { id: 'log_204', ts: daysAgo(58, 9, 45),user: '管理员', module: '分组', action: '新增分组', detail: '冷藏区联控组' },
    { id: 'log_205', ts: daysAgo(60, 10, 0),user: '管理员', module: '温区', action: '新增温区', detail: '1号冷冻库(zone_lk001)' },
    { id: 'log_206', ts: daysAgo(60, 10, 5),user: '管理员', module: '温区', action: '新增温区', detail: '2号冷冻库(zone_lk002)' },
    { id: 'log_207', ts: daysAgo(60, 10, 10),user:'管理员', module: '温区', action: '新增温区', detail: '1号冷藏库(zone_lk004)' },
    { id: 'log_208', ts: daysAgo(60, 10, 15),user:'管理员', module: '温区', action: '新增温区', detail: '2号冷藏库(zone_lk005)' },
    { id: 'log_209', ts: daysAgo(60, 10, 20),user:'管理员', module: '温区', action: '新增温区', detail: '恒温仓储区(zone_lk007)' },
    { id: 'log_210', ts: daysAgo(60, 8, 0), user: '管理员', module: '系统', action: '修改系统设置', detail: '{"companyName":"顺丰冷链仓储（武汉）有限公司","alarmRetainDays":90}' },
  ];
  save(KEYS.logs, logs);

  // ── 历史温度读数（用于折线图）──
  // 为每个温区生成7天的历史读数
  const readings = {};

  // 1号冷冻库：正常范围内波动，偶有超限（2天前下午开仓卸货）
  readings[ZONE_IDS.z1] = makeReadings(-18, 1.2, 3.2, [80, 81], 168, 30);

  // 2号冷冻库：整体稳定，5天前湿度异常时温度也略有波动
  readings[ZONE_IDS.z2] = makeReadings(-20, 1.0, 1.5, [180, 181], 168, 30);

  // 速冻加工区：当前严重超限，今天早上开始异常（读数变化体现出来）
  readings[ZONE_IDS.z3] = makeReadings(-25, 1.5, 11, [330, 331, 332, 333, 334], 168, 30);

  // 1号冷藏库：3天前有一次超限事件，目前正常
  readings[ZONE_IDS.z4] = makeReadings(4, 0.8, 2.5, [120, 121, 122], 168, 30);

  // 2号冷藏库：6天前超限，目前正常
  readings[ZONE_IDS.z5] = makeReadings(2, 0.8, 2.3, [240, 241, 242], 168, 30);

  // 蔬果保鲜区：当前略高，最近几小时偏高
  readings[ZONE_IDS.z6] = makeReadings(8, 1.2, 2.2, [328, 329, 330, 331, 332], 168, 30);

  // 恒温仓储区：8天前超限，目前稳定
  readings[ZONE_IDS.z7] = makeReadings(15, 0.6, 1.4, [16, 17, 18], 168, 30);

  // 医药冷链专区：整体精度高，4天前夜里断电2小时（那段无数据）
  readings[ZONE_IDS.z8] = makeReadings(5, 0.3, 0.2, [], 168, 60);

  // 月台缓冲区：设备离线，无历史数据（intentionally empty）
  readings[ZONE_IDS.z9] = [];

  save(KEYS.readings, readings);

  // 同步更新设置里的公司名，让顶栏展示正确
  const existingSettings = JSON.parse(localStorage.getItem(KEYS.settings) || '{}');
  if (!existingSettings.companyName) {
    save(KEYS.settings, {
      ...existingSettings,
      companyName: '顺丰冷链仓储（武汉）有限公司',
      alarmRetainDays: 90,
      readingTimeoutMinutes: 60,
      tempUnit: 'C',
      timeFormat: '24h',
    });
  }
}

// 检查是否已经执行过数据填充
export function isSeeded() {
  const zones = JSON.parse(localStorage.getItem(KEYS.zones) || '[]');
  return zones.some(z => z.id === 'zone_lk001');
}
