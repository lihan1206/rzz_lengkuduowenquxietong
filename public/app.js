import { isInitialized, initSystem, login, logout, getSession } from './security.js';
import { loadAll, state } from './state.js';
import { seedInitialData, isSeeded } from './seed.js';
import {
  renderDashboard, renderZones, renderGroups, renderAlarms,
  renderLogs, renderUsers, renderSettings,
  updateHeaderAlarmCount, toast,
  svgMenu, svgZone, svgGroup, svgAlarm, svgLog, svgUser, svgSettings, svgChart, svgSnow,
  setNavigate,
} from './render.js';

// 把路由函数注入到 render.js，让它可以跳页
setNavigate(navigateTo);

// 路由表
const routes = {
  dashboard: renderDashboard,
  zones: renderZones,
  groups: renderGroups,
  alarms: renderAlarms,
  logs: renderLogs,
  users: renderUsers,
  settings: renderSettings,
};

let currentPage = 'dashboard';

function navigateTo(page) {
  currentPage = page;
  const content = document.getElementById('content');
  if (!content) return;

  // 更新导航高亮
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });

  const renderer = routes[page];
  if (renderer) {
    renderer(content);
  }
}

// ── 登录页 ──

function showLoginPage() {
  document.getElementById('app').innerHTML = `
    <div id="login-page">
      <div class="login-box">
        <div class="login-logo">
          <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
            <rect width="52" height="52" rx="12" fill="rgba(31,155,212,0.1)" stroke="rgba(31,155,212,0.3)" stroke-width="1"/>
            <path d="M26 10 L26 42 M18 18 L26 10 L34 18 M18 34 L26 42 L34 34" stroke="#1f9bd4" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="26" cy="26" r="5" fill="none" stroke="#0cc4c4" stroke-width="2"/>
            <path d="M12 26 L21 26 M31 26 L40 26" stroke="#1f9bd4" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <h1>冷库多温区协同控制管理平台</h1>
        </div>
        <div class="form-group">
          <label>用户名</label>
          <input type="text" id="login-username" placeholder="请输入用户名" autocomplete="username">
        </div>
        <div class="form-group">
          <label>密码</label>
          <input type="password" id="login-password" placeholder="请输入密码" autocomplete="current-password">
        </div>
        <div id="login-error" class="form-error" style="min-height:18px;margin-bottom:10px"></div>
        <button class="btn btn-primary btn-full" id="login-btn">登录</button>
      </div>
    </div>
    <div id="toast-container"></div>
  `;

  const doLogin = async () => {
    const username = document.getElementById('login-username').value.trim();
    const password = document.getElementById('login-password').value;
    const errEl = document.getElementById('login-error');
    const btn = document.getElementById('login-btn');

    if (!username || !password) {
      errEl.textContent = '请填写用户名和密码';
      return;
    }

    btn.disabled = true;
    btn.textContent = '登录中...';
    try {
      await login(username, password);
      loadAll();
      showMainLayout();
    } catch (e) {
      errEl.textContent = e.message;
      btn.disabled = false;
      btn.textContent = '登录';
    }
  };

  document.getElementById('login-btn').addEventListener('click', doLogin);
  document.getElementById('login-password').addEventListener('keydown', e => {
    if (e.key === 'Enter') doLogin();
  });
}

// ── 首次初始化页 ──

function showInitPage() {
  document.getElementById('app').innerHTML = `
    <div id="login-page">
      <div class="login-box">
        <div class="login-logo">
          <svg width="52" height="52" viewBox="0 0 52 52" fill="none">
            <rect width="52" height="52" rx="12" fill="rgba(31,155,212,0.1)" stroke="rgba(31,155,212,0.3)" stroke-width="1"/>
            <path d="M26 10 L26 42 M18 18 L26 10 L34 18 M18 34 L26 42 L34 34" stroke="#1f9bd4" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="26" cy="26" r="5" fill="none" stroke="#0cc4c4" stroke-width="2"/>
            <path d="M12 26 L21 26 M31 26 L40 26" stroke="#1f9bd4" stroke-width="2" stroke-linecap="round"/>
          </svg>
          <h1>冷库多温区协同控制管理平台</h1>
          <div class="login-subtitle">首次使用，请创建管理员账号</div>
        </div>
        <div class="form-group">
          <label>公司/机构名称</label>
          <input type="text" id="init-company" placeholder="请输入公司或机构名称">
        </div>
        <div class="form-group">
          <label>管理员用户名 <span class="text-danger">*</span></label>
          <input type="text" id="init-username" placeholder="请设置管理员用户名">
        </div>
        <div class="form-group">
          <label>管理员密码 <span class="text-danger">*</span></label>
          <input type="password" id="init-password" placeholder="请设置密码（至少6位）">
        </div>
        <div class="form-group">
          <label>确认密码 <span class="text-danger">*</span></label>
          <input type="password" id="init-password2" placeholder="再次输入密码">
        </div>
        <div id="init-error" class="form-error" style="min-height:18px;margin-bottom:10px"></div>
        <button class="btn btn-primary btn-full" id="init-btn">完成初始化并进入系统</button>
      </div>
    </div>
    <div id="toast-container"></div>
  `;

  document.getElementById('init-btn').addEventListener('click', async () => {
    const company = document.getElementById('init-company').value.trim();
    const username = document.getElementById('init-username').value.trim();
    const password = document.getElementById('init-password').value;
    const password2 = document.getElementById('init-password2').value;
    const errEl = document.getElementById('init-error');
    const btn = document.getElementById('init-btn');

    if (!username) { errEl.textContent = '请填写管理员用户名'; return; }
    if (password.length < 6) { errEl.textContent = '密码不能少于6位'; return; }
    if (password !== password2) { errEl.textContent = '两次密码不一致'; return; }

    btn.disabled = true;
    try {
      await initSystem(username, password, company);
      const sess = await login(username, password);
      // 首次进入系统时写入初始业务数据
      if (!isSeeded()) seedInitialData(sess.userId);
      loadAll();
      showMainLayout();
    } catch (e) {
      errEl.textContent = e.message;
      btn.disabled = false;
    }
  });
}

// ── 主布局 ──

function showMainLayout() {
  const session = getSession();
  const isAdmin = session?.role === 'admin';
  const settings = state.settings;

  document.getElementById('app').innerHTML = `
    <div id="header">
      <div class="header-brand">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
          <rect width="28" height="28" rx="7" fill="rgba(31,155,212,0.15)"/>
          <path d="M14 5 L14 23 M10 9 L14 5 L18 9 M10 19 L14 23 L18 19" stroke="#1f9bd4" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="14" cy="14" r="3" fill="none" stroke="#0cc4c4" stroke-width="1.5"/>
          <path d="M6 14 L11 14 M17 14 L22 14" stroke="#1f9bd4" stroke-width="1.5" stroke-linecap="round"/>
        </svg>
        <span>冷库管控平台</span>
      </div>
      <div class="header-status">
        ${settings.companyName ? `<span class="status-badge"><span class="dot"></span>${settings.companyName}</span>` : ''}
        <span class="status-badge" id="header-system-status"><span class="dot"></span>系统运行中</span>
      </div>
      <div class="header-right">
        <button class="header-alarm-btn" id="header-alarm-btn">
          ${svgAlarm()}
          <span id="header-alarm-count" class="alarm-count" style="${state.activeAlarmCount === 0 ? 'display:none' : ''}">${state.activeAlarmCount}</span>
          告警
        </button>
        <div class="header-user" id="header-user-btn">
          ${svgUser()}
          <span>${session?.username}</span>
          <span style="font-size:11px;color:var(--text-muted);margin-left:2px">${session?.role === 'admin' ? '管理员' : session?.role === 'operator' ? '操作员' : '查看员'}</span>
        </div>
        <button class="btn btn-ghost btn-sm" id="header-logout">退出</button>
      </div>
    </div>

    <div id="main-layout">
      <nav id="sidebar">
        <div class="nav-section">
          <div class="nav-section-label">监控</div>
          <button class="nav-item" data-page="dashboard">${svgChart()} 总览仪表盘</button>
          <button class="nav-item" data-page="zones">${svgZone()} 温区管理</button>
          <button class="nav-item" data-page="groups">${svgGroup()} 分组协同控制</button>
        </div>
        <div class="nav-section">
          <div class="nav-section-label">管理</div>
          <button class="nav-item" data-page="alarms">${svgAlarm()} 告警中心<span id="nav-alarm-badge" style="margin-left:auto;display:${state.activeAlarmCount>0?'':'none'}">${state.activeAlarmCount > 0 ? `<span class="badge badge-danger">${state.activeAlarmCount}</span>` : ''}</span></button>
          <button class="nav-item" data-page="logs">${svgLog()} 日志与回放</button>
          ${isAdmin ? `
            <button class="nav-item" data-page="users">${svgUser()} 账号与权限</button>
            <button class="nav-item" data-page="settings">${svgSettings()} 系统设置</button>
          ` : ''}
        </div>
      </nav>

      <main id="content"></main>
    </div>

    <div id="toast-container"></div>
  `;

  // 绑定导航点击
  document.querySelectorAll('.nav-item[data-page]').forEach(btn => {
    btn.addEventListener('click', () => navigateTo(btn.dataset.page));
  });

  document.getElementById('header-alarm-btn')?.addEventListener('click', () => navigateTo('alarms'));
  document.getElementById('header-logout')?.addEventListener('click', () => {
    logout();
    showLoginPage();
  });

  // 进入默认页
  navigateTo('dashboard');
}

// ── 启动 ──

async function boot() {
  if (!isInitialized()) {
    showInitPage();
  } else {
    const session = getSession();
    if (session) {
      // 已有 session 但还没有业务数据时（比如清除过 zone 数据），补充写入
      if (!isSeeded()) seedInitialData(session.userId);
      loadAll();
      showMainLayout();
    } else {
      showLoginPage();
    }
  }
}

boot();
