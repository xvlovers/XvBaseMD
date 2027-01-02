import os from 'node:os';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { delay } from '../utils/helper.js';

const execAsync = promisify(exec);

function cpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const c of cpus) {
    idle += c.times.idle;
    total += c.times.user + c.times.nice + c.times.sys + c.times.idle + c.times.irq;
  }
  return { idle, total };
}

export async function getCpuUsage(sampleMs = 500) {
  const a = cpuTimes();
  await delay(sampleMs);
  const b = cpuTimes();
  const idleDiff = b.idle - a.idle;
  const totalDiff = b.total - a.total;
  const cpus = os.cpus();
  const usage =
    totalDiff === 0 ? 0 : Math.max(0, Math.min(100, (1 - idleDiff / totalDiff) * 100));
  return {
    usage,
    cores: cpus.length,
    model: cpus[0]?.model || 'unknown',
    load: os.loadavg(),
    uptimeSec: os.uptime(),
  };
}

export function getMemory() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  const proc = process.memoryUsage();
  return {
    total,
    free,
    used,
    usedPct: total ? (used / total) * 100 : 0,
    process: {
      rss: proc.rss,
      heapTotal: proc.heapTotal,
      heapUsed: proc.heapUsed,
      external: proc.external,
    },
    heapPct: proc.heapTotal ? (proc.heapUsed / proc.heapTotal) * 100 : 0,
  };
}

async function tryExec(cmd, timeout = 3000) {
  try {
    const { stdout } = await execAsync(cmd, { timeout, windowsHide: true });
    return String(stdout || '').trim();
  } catch {
    return null;
  }
}

export async function getGpu() {
  const nv = await tryExec(
    'nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits',
  );
  if (nv) {
    const gpus = nv
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [name, util, memUsed, memTotal, temp] = line.split(',').map((s) => s.trim());
        return {
          vendor: 'NVIDIA',
          name: name || 'NVIDIA GPU',
          utilPct: Number(util) || 0,
          memUsedMb: Number(memUsed) || 0,
          memTotalMb: Number(memTotal) || 0,
          tempC: temp && temp !== '[N/A]' ? Number(temp) : null,
        };
      });
    if (gpus.length) return { available: true, gpus };
  }

  const amd = await tryExec('rocm-smi --showuse --showtemp --csv');
  if (amd) {
    return {
      available: true,
      gpus: [{ vendor: 'AMD', name: 'ROCm GPU', utilPct: null }],
    };
  }

  const intel = await tryExec('intel_gpu_top -J -c 1', 2500);
  if (intel) {
    return {
      available: true,
      gpus: [{ vendor: 'Intel', name: 'Intel GPU', utilPct: null }],
    };
  }

  return { available: false, gpus: [] };
}

export async function getSystemStats() {
  const [cpu, gpu] = await Promise.all([getCpuUsage(), getGpu()]);
  const mem = getMemory();
  return { cpu, mem, gpu };
}