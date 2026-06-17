// Canvas 折线图，完全自写，不依赖任何图表库
// 调用方传入 canvas 元素和数据，函数内部负责清空和重绘

// 颜色常量和样式与 CSS 变量保持视觉一致
const PALETTE = [
  '#1f9bd4', '#0cc4c4', '#6ab4f5', '#2ea043',
  '#d29922', '#da3633', '#7c69ef', '#c96ecf',
];

// 绘制多系列温度趋势折线图
// series: [{label, data: [{ts, value}], color?}]
// options: { yLabel, unit, height }
function drawLineChart(canvas, series, options = {}) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.offsetWidth || canvas.width;
  const height = options.height || 220;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.width = width + 'px';
  canvas.style.height = height + 'px';

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const pad = { top: 16, right: 20, bottom: 40, left: 52 };
  const W = width - pad.left - pad.right;
  const H = height - pad.top - pad.bottom;

  // 清空
  ctx.clearRect(0, 0, width, height);

  // 背景
  ctx.fillStyle = '#1c2330';
  ctx.fillRect(0, 0, width, height);

  // 合并所有数据点求范围
  let allValues = [];
  series.forEach(s => s.data.forEach(p => allValues.push(p.value)));

  if (allValues.length === 0) {
    ctx.fillStyle = '#4d5f74';
    ctx.font = '13px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('暂无数据', width / 2, height / 2);
    return;
  }

  let minV = Math.min(...allValues);
  let maxV = Math.max(...allValues);
  // 留出一点余量
  const range = maxV - minV || 2;
  minV -= range * 0.1;
  maxV += range * 0.1;

  // 时间范围
  let allTs = [];
  series.forEach(s => s.data.forEach(p => allTs.push(p.ts)));
  const minTs = Math.min(...allTs);
  const maxTs = Math.max(...allTs);
  const tsRange = maxTs - minTs || 1;

  // 坐标转换
  const tx = ts => pad.left + ((ts - minTs) / tsRange) * W;
  const ty = v => pad.top + H - ((v - minV) / (maxV - minV)) * H;

  // 网格线
  ctx.strokeStyle = '#2a3545';
  ctx.lineWidth = 1;
  const gridLines = 5;
  for (let i = 0; i <= gridLines; i++) {
    const y = pad.top + (H / gridLines) * i;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(pad.left + W, y);
    ctx.stroke();

    const val = maxV - ((maxV - minV) / gridLines) * i;
    ctx.fillStyle = '#4d5f74';
    ctx.font = '11px "Consolas", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val.toFixed(1), pad.left - 6, y + 4);
  }

  // X 轴时间标签
  const tickCount = Math.min(6, allTs.length);
  ctx.fillStyle = '#4d5f74';
  ctx.font = '11px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  for (let i = 0; i <= tickCount; i++) {
    const ts = minTs + (tsRange / tickCount) * i;
    const x = pad.left + (W / tickCount) * i;
    const d = new Date(ts);
    const label = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
    ctx.fillText(label, x, height - pad.bottom + 16);
  }

  // 系列折线
  series.forEach((s, idx) => {
    if (s.data.length === 0) return;
    const color = s.color || PALETTE[idx % PALETTE.length];
    const sorted = [...s.data].sort((a, b) => a.ts - b.ts);

    // 渐变填充区域
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + H);
    grad.addColorStop(0, color + '33');
    grad.addColorStop(1, color + '00');

    ctx.beginPath();
    sorted.forEach((p, i) => {
      const x = tx(p.ts);
      const y = ty(p.value);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    // 闭合路径做填充
    ctx.lineTo(tx(sorted[sorted.length - 1].ts), pad.top + H);
    ctx.lineTo(tx(sorted[0].ts), pad.top + H);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 折线本身
    ctx.beginPath();
    sorted.forEach((p, i) => {
      const x = tx(p.ts);
      const y = ty(p.value);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 最后一个点高亮
    const last = sorted[sorted.length - 1];
    ctx.beginPath();
    ctx.arc(tx(last.ts), ty(last.value), 4, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = '#1c2330';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  });

  // 目标温度参考线（如果 options 里传了）
  if (options.targetLines) {
    options.targetLines.forEach(({ value, color, label }) => {
      const y = ty(value);
      if (y < pad.top || y > pad.top + H) return;
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + W, y);
      ctx.strokeStyle = color || '#d29922';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
      if (label) {
        ctx.fillStyle = color || '#d29922';
        ctx.font = '11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(label, pad.left + 4, y - 3);
      }
    });
  }

  // Y轴单位
  ctx.fillStyle = '#4d5f74';
  ctx.font = '11px "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(14, pad.top + H / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(options.yLabel || '温度(℃)', 0, 0);
  ctx.restore();
}

// 绘制简化的小型迷你折线图（用于温区卡片内）
function drawSparkline(canvas, data, color = '#1f9bd4') {
  if (!canvas || data.length < 2) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.offsetWidth || 120;
  const height = canvas.offsetHeight || 36;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  const values = data.map(d => d.value);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const range = maxV - minV || 1;

  const tx = i => (i / (data.length - 1)) * width;
  const ty = v => height - ((v - minV) / range) * (height - 4) - 2;

  ctx.beginPath();
  data.forEach((d, i) => {
    const x = tx(i);
    const y = ty(d.value);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// 绘制简单的分组状态柱状图
// data: [{label, running, waiting, idle}]
function drawGroupBar(canvas, data) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.offsetWidth || 400;
  const height = 160;

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  canvas.style.height = height + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#1c2330';
  ctx.fillRect(0, 0, width, height);

  if (!data || data.length === 0) {
    ctx.fillStyle = '#4d5f74';
    ctx.font = '12px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('暂无数据', width / 2, height / 2);
    return;
  }

  const pad = { top: 14, bottom: 30, left: 16, right: 16 };
  const barW = Math.min(60, (width - pad.left - pad.right) / data.length - 12);
  const barH = height - pad.top - pad.bottom;

  const maxTotal = Math.max(...data.map(d => (d.running || 0) + (d.waiting || 0) + (d.idle || 0)), 1);

  data.forEach((d, idx) => {
    const x = pad.left + idx * ((width - pad.left - pad.right) / data.length) + (width - pad.left - pad.right) / data.length / 2 - barW / 2;
    const total = (d.running || 0) + (d.waiting || 0) + (d.idle || 0);

    const segments = [
      { val: d.running || 0, color: '#2ea043' },
      { val: d.waiting || 0, color: '#d29922' },
      { val: d.idle || 0, color: '#2a3545' },
    ];

    let y = pad.top + barH;
    segments.forEach(seg => {
      const h = (seg.val / maxTotal) * barH;
      if (h > 0) {
        y -= h;
        ctx.fillStyle = seg.color;
        ctx.fillRect(x, y, barW, h);
      }
    });

    ctx.fillStyle = '#8b9ab0';
    ctx.font = '11px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    // 超长截断
    const label = d.label.length > 6 ? d.label.slice(0, 5) + '…' : d.label;
    ctx.fillText(label, x + barW / 2, height - pad.bottom + 14);
  });
}

export { drawLineChart, drawSparkline, drawGroupBar, PALETTE };
