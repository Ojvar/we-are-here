import type { PlanBillingInterval } from '../generated/prisma/client.js';

export function addBillingPeriod(start: Date, interval: PlanBillingInterval): Date {
  const end = new Date(start.getTime());
  if (interval === 'YEARLY') {
    end.setUTCFullYear(end.getUTCFullYear() + 1);
    return end;
  }
  end.setUTCMonth(end.getUTCMonth() + 1);
  return end;
}
