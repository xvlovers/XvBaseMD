import { getSystemStats } from '../../src/owner/sysinfo.js';
import { formatBytes, formatDuration } from '../../src/utils/helper.js';

function pad(n) {
  return String(n).padStart(2, '0');
}

function bar(pct, width = 12) {
  const filled = Math.round((Math.max(0, Math.min(100, pct)) / 100) * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

export default {
  name: 'sys',
  command: ['sys', 'stats', 'status'],
  run: async (ctx) => {
    const { cpu, mem, gpu } = await getSystemStats();
    const L = [];

    L.push('💻 *System*');
    L.push('');

    L.push('*CPU*');
    L.push(`  [${bar(cpu.usage)}] ${cpu.usage.toFixed(1)}%`);
    L.push(`  ${cpu.cores} cores · ${cpu.model.slice(0, 48)}`);
    L.push(`  Load: ${cpu.load.map((v) => v.toFixed(2)).join(' / ')}`);
    L.push(`  Uptime: ${formatDuration(cpu.uptimeSec * 1000)}`);
    L.push('');

    L.push('*Memory*');
    L.push(`  [${bar(mem.usedPct)}] ${mem.usedPct.toFixed(1)}%`);
    L.push(`  ${formatBytes(mem.used)} / ${formatBytes(mem.total)}`);
    L.push(`  Process RSS: ${formatBytes(mem.process.rss)}`);
    L.push(
      `  Heap: ${formatBytes(mem.process.heapUsed)} / ${formatBytes(mem.process.heapTotal)} (${mem.heapPct.toFixed(1)}%)`,
    );
    L.push(`  External: ${formatBytes(mem.process.external)}`);
    L.push('');

    L.push('*GPU*');
    if (!gpu.available) {
      L.push('  N/A (nvidia-smi / rocm-smi / intel_gpu_top tidak ada)');
    } else {
      for (const g of gpu.gpus) {
        if (g.utilPct != null) {
          L.push(`  [${bar(g.utilPct)}] ${g.utilPct}%`);
          L.push(`  ${g.name}`);
          L.push(
            `  VRAM: ${g.memUsedMb}/${g.memTotalMb} MB · Temp: ${g.tempC != null ? g.tempC + '°C' : '-'}`,
          );
        } else {
          L.push(`  ${g.vendor}: ${g.name}`);
        }
      }
    }

    await ctx.reply(L.join('\n'));
  },
};