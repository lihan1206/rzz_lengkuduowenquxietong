import { KEYS, load, save, genId, fmtTime } from './storage.js';

// 密码用 SHA-256 做单向散列存储，不存明文
// 浏览器原生 SubtleCrypto，不引入外部库
async function hashPassword(raw) {
  const enc = new TextEncoder();
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(raw));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

async function verifyPassword(raw, hashed) {
  return (await hashPassword(raw)) === hashed;
}

// 检查是否已完成初始化（是否存在管理员账号）
function isInitialized() {
  const users = load(KEYS.users);
  return Array.isArray(users) && users.length > 0;
}

// 首次初始化，创建管理员账号和系统基础设置
async function initSystem(username, password, companyName) {
  if (isInitialized()) throw new Error('系统已初始化');

  const hashed = await hashPassword(password);
  const admin = {
    id: genId('usr'),
    username,
    passwordHash: hashed,
    role: 'admin',
    enabled: true,
    createdAt: Date.now(),
    lastLogin: null,
  };

  save(KEYS.users, [admin]);
  save(KEYS.settings, {
    companyName,
    alarmRetainDays: 90,
    readingTimeoutMinutes: 60,
    tempUnit: 'C',
    timeFormat: '24h',
  });
}

async function login(username, password) {
  const users = load(KEYS.users) || [];
  const user = users.find(u => u.username === username);
  if (!user) throw new Error('账号不存在');
  if (!user.enabled) throw new Error('账号已禁用');

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) throw new Error('密码错误');

  // 更新最后登录时间
  user.lastLogin = Date.now();
  save(KEYS.users, users);

  const session = {
    userId: user.id,
    username: user.username,
    role: user.role,
    loginAt: Date.now(),
  };
  save(KEYS.session, session);
  return session;
}

function logout() {
  localStorage.removeItem(KEYS.session);
}

function getSession() {
  return load(KEYS.session);
}

// 当前角色权限检查
// admin: 全部  operator: 监控+控制+告警处理  viewer: 只读
function canDo(action) {
  const session = getSession();
  if (!session) return false;
  if (session.role === 'admin') return true;

  const operatorAllowed = [
    'view', 'read_input', 'alarm_handle', 'zone_control', 'group_control'
  ];
  const viewerAllowed = ['view'];

  if (session.role === 'operator') return operatorAllowed.includes(action);
  if (session.role === 'viewer') return viewerAllowed.includes(action);
  return false;
}

// 用户管理
function getUsers() {
  return load(KEYS.users) || [];
}

async function addUser(username, password, role) {
  const users = getUsers();
  if (users.find(u => u.username === username)) throw new Error('用户名已存在');
  const hashed = await hashPassword(password);
  const user = {
    id: genId('usr'),
    username,
    passwordHash: hashed,
    role,
    enabled: true,
    createdAt: Date.now(),
    lastLogin: null,
  };
  users.push(user);
  save(KEYS.users, users);
  return user;
}

async function resetPassword(userId, newPassword) {
  const users = getUsers();
  const u = users.find(u => u.id === userId);
  if (!u) throw new Error('用户不存在');
  u.passwordHash = await hashPassword(newPassword);
  save(KEYS.users, users);
}

function toggleUser(userId, enabled) {
  const users = getUsers();
  const u = users.find(u => u.id === userId);
  if (!u) return;
  u.enabled = enabled;
  save(KEYS.users, users);
}

function changeRole(userId, role) {
  const users = getUsers();
  const u = users.find(u => u.id === userId);
  if (!u) return;
  u.role = role;
  save(KEYS.users, users);
}

// 最多只允许删除非管理员账号，管理员至少保留一个
function deleteUser(userId) {
  const users = getUsers();
  const u = users.find(u => u.id === userId);
  if (!u) return;
  const session = getSession();
  if (u.id === session?.userId) throw new Error('不能删除当前登录账号');
  const admins = users.filter(u => u.role === 'admin' && u.enabled);
  if (u.role === 'admin' && admins.length <= 1) throw new Error('至少保留一个管理员账号');
  const filtered = users.filter(u => u.id !== userId);
  save(KEYS.users, filtered);
}

export {
  isInitialized, initSystem, login, logout, getSession, canDo,
  getUsers, addUser, resetPassword, toggleUser, changeRole, deleteUser,
};
