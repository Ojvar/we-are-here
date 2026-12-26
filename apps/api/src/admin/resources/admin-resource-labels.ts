export interface AdminRelationRef {
  resource: string;
  id: string;
  label: string;
  subtitle?: string;
  verified?: boolean;
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function shortId(value: unknown): string {
  const id = text(value);
  return id ? id.slice(0, 8) : 'record';
}

function nested(row: Record<string, unknown>, key: string): Record<string, unknown> | undefined {
  const value = row[key];
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function labeled(
  label: string,
  subtitle?: string,
  verified?: boolean,
): { label: string; subtitle?: string; verified?: boolean } {
  return {
    label,
    ...(subtitle ? { subtitle } : {}),
    ...(verified ? { verified: true } : {}),
  };
}

export function userLabel(row: Record<string, unknown>): { label: string; subtitle?: string } {
  const profile = nested(row, 'profile');
  const displayName = text(profile?.displayName) ?? text(row.displayName);
  const email = text(row.email);
  if (displayName && email) {
    return labeled(displayName, email);
  }
  return labeled(displayName ?? email ?? text(row.phoneE164) ?? shortId(row.id ?? row.userId));
}

export function buildResourceLabel(
  resourceKey: string,
  row: Record<string, unknown>,
): { label: string; subtitle?: string; verified?: boolean } {
  switch (resourceKey) {
    case 'users':
    case 'user-profiles':
    case 'user-preferences':
      return userLabel(row);
    case 'organizations':
      return labeled(text(row.name) ?? shortId(row.id), text(row.slug), Boolean(row.verifiedAt));
    case 'organization-members': {
      const user = nested(row, 'user');
      const organization = nested(row, 'organization');
      const userInfo = user ? userLabel(user) : labeled(shortId(row.userId));
      return labeled(userInfo.label, text(organization?.name) ?? userInfo.subtitle);
    }
    case 'plans':
      return labeled(text(row.name) ?? text(row.code) ?? shortId(row.id), text(row.code));
    case 'plan-features':
      return labeled(text(row.featureKey) ?? shortId(row.id));
    case 'subscriptions': {
      const plan = nested(row, 'plan');
      return labeled(text(plan?.name) ?? `Subscription ${shortId(row.id)}`, text(row.status));
    }
    case 'tours':
      return labeled(text(row.title) ?? shortId(row.id), text(row.slug));
    case 'tour-categories':
      return labeled(text(row.name) ?? text(row.slug) ?? shortId(row.id));
    case 'tour-groups':
      return labeled(text(row.title) ?? shortId(row.id), text(row.status));
    case 'tour-schedules':
      return labeled(`Schedule ${shortId(row.id)}`, text(row.startsAt));
    case 'tour-stops':
    case 'tour-group-checkpoints':
    case 'geofence-rules':
    case 'memory-albums':
      return labeled(text(row.name) ?? text(row.title) ?? shortId(row.id));
    case 'bookings':
      return labeled(`Booking ${shortId(row.id)}`, text(row.status));
    case 'payments':
      return labeled(`Payment ${shortId(row.id)}`, text(row.status));
    case 'payout-requests':
      return labeled(`Payout ${shortId(row.id)}`, text(row.status));
    case 'ledger-journals':
      return labeled(text(row.description) ?? `Journal ${shortId(row.id)}`);
    case 'ledger-accounts':
      return labeled(text(row.name) ?? text(row.code) ?? shortId(row.id));
    case 'commission-rules':
      return labeled(`${text(row.code) ?? 'rule'} v${String(row.version ?? '')}`.trim());
    case 'complaints':
      return labeled(text(row.category) ?? `Complaint ${shortId(row.id)}`, text(row.status));
    case 'memories':
      return labeled(text(row.caption) ?? `Memory ${shortId(row.id)}`);
    case 'chat-conversations':
      return labeled(`${text(row.type) ?? 'Chat'} ${shortId(row.id)}`);
    case 'chat-messages':
      return labeled(text(row.body) ?? text(row.presetCode) ?? `Message ${shortId(row.id)}`);
    case 'call-sessions':
      return labeled(`${text(row.kind) ?? 'Call'} ${shortId(row.id)}`, text(row.status));
    case 'moderation-actions':
      return labeled(text(row.action) ?? shortId(row.id), text(row.targetType));
    case 'audit-logs':
      return labeled(text(row.action) ?? shortId(row.id), text(row.resourceType));
    case 'support-notes':
      return labeled(text(row.body)?.slice(0, 48) ?? `Note ${shortId(row.id)}`);
    default:
      return labeled(
        text(row.title) ??
          text(row.name) ??
          text(row.displayName) ??
          text(row.email) ??
          text(row.code) ??
          text(row.body) ??
          `${resourceKey} ${shortId(row.id ?? row.userId)}`,
      );
  }
}
