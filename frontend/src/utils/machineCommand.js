import { machinesApi } from '@/api/machines.api';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function runAndWait(machineId, body, { every = 3000, timeout = 120000 } = {}) {
  const command = await machinesApi.queueCommand(machineId, body);
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    await sleep(every);
    const found = (await machinesApi.commands(machineId)).find(c => c.id === command.id);
    if (found && (found.status === 'DONE' || found.status === 'FAILED')) return found;
  }
  return { ...command, status: 'TIMEOUT' };
}
