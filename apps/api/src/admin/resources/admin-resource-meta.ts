import type { AdminResourceDefinition } from './admin-resource.types.js';

export type AdminFieldKind =
  | 'id'
  | 'text'
  | 'longtext'
  | 'number'
  | 'boolean'
  | 'enum'
  | 'datetime'
  | 'money'
  | 'json'
  | 'coordinates'
  | 'relation';

export interface AdminRelationBinding {
  field: string;
  relation: string;
  resource: string;
  nested?: Record<string, unknown>;
}

export interface AdminFieldMeta {
  key: string;
  kind: AdminFieldKind;
  relationResource?: string;
  currencyField?: string;
  defaultVisible: boolean;
}

const USER_INCLUDE = { profile: true };

const RELATION_BY_FIELD: Record<string, Omit<AdminRelationBinding, 'field'>> = {
  userId: { relation: 'user', resource: 'users', nested: USER_INCLUDE },
  ownerUserId: { relation: 'owner', resource: 'users', nested: USER_INCLUDE },
  bookerUserId: { relation: 'booker', resource: 'users', nested: USER_INCLUDE },
  subscriberUserId: { relation: 'subscriber', resource: 'users', nested: USER_INCLUDE },
  payerUserId: { relation: 'payer', resource: 'users', nested: USER_INCLUDE },
  leaderUserId: { relation: 'leader', resource: 'users', nested: USER_INCLUDE },
  reviewerUserId: { relation: 'reviewer', resource: 'users', nested: USER_INCLUDE },
  authorUserId: { relation: 'author', resource: 'users', nested: USER_INCLUDE },
  actorUserId: { relation: 'actor', resource: 'users', nested: USER_INCLUDE },
  moderatorUserId: { relation: 'moderator', resource: 'users', nested: USER_INCLUDE },
  assignedByUserId: { relation: 'assignedBy', resource: 'users', nested: USER_INCLUDE },
  createdByUserId: { relation: 'createdBy', resource: 'users', nested: USER_INCLUDE },
  verifiedByUserId: { relation: 'verifiedBy', resource: 'users', nested: USER_INCLUDE },
  invitedByUserId: { relation: 'invitedBy', resource: 'users', nested: USER_INCLUDE },
  senderId: { relation: 'sender', resource: 'users', nested: USER_INCLUDE },
  complainantUserId: { relation: 'complainant', resource: 'users', nested: USER_INCLUDE },
  organizationId: { relation: 'organization', resource: 'organizations' },
  tourId: { relation: 'tour', resource: 'tours' },
  tourGroupId: { relation: 'tourGroup', resource: 'tour-groups' },
  planId: { relation: 'plan', resource: 'plans' },
  fromPlanId: { relation: 'fromPlan', resource: 'plans' },
  toPlanId: { relation: 'toPlan', resource: 'plans' },
  bookingId: { relation: 'booking', resource: 'bookings' },
  paymentId: { relation: 'payment', resource: 'payments' },
  subscriptionId: { relation: 'subscription', resource: 'subscriptions' },
  categoryId: { relation: 'category', resource: 'tour-categories' },
  providerId: { relation: 'provider', resource: 'payment-providers' },
  journalId: { relation: 'journal', resource: 'ledger-journals' },
  accountId: { relation: 'account', resource: 'ledger-accounts' },
  conversationId: { relation: 'conversation', resource: 'chat-conversations' },
  sessionId: { relation: 'session', resource: 'call-sessions' },
  memoryId: { relation: 'memory', resource: 'memories' },
  albumId: { relation: 'album', resource: 'memory-albums' },
  checkpointId: { relation: 'checkpoint', resource: 'tour-group-checkpoints' },
  familyId: { relation: 'family', resource: 'session-families' },
  mediaAssetId: { relation: 'mediaAsset', resource: 'media-assets' },
  commissionRuleId: { relation: 'commissionRule', resource: 'commission-rules' },
  scheduleId: { relation: 'schedule', resource: 'tour-schedules' },
  tourStopId: { relation: 'tourStop', resource: 'tour-stops' },
  geofenceRuleId: { relation: 'geofenceRule', resource: 'geofence-rules' },
  consentId: { relation: 'consent', resource: 'location-consents' },
  messageId: { relation: 'message', resource: 'chat-messages' },
};

const RELATION_OVERRIDES: Record<string, AdminRelationBinding[]> = {
  users: [],
  tours: [
    { field: 'organizationId', relation: 'organization', resource: 'organizations' },
    { field: 'categoryId', relation: 'category', resource: 'tour-categories' },
    { field: 'ownerUserId', relation: 'ownerUser', resource: 'users', nested: USER_INCLUDE },
    { field: 'createdByUserId', relation: 'createdBy', resource: 'users', nested: USER_INCLUDE },
  ],
  payments: [
    { field: 'payerUserId', relation: 'payer', resource: 'users', nested: USER_INCLUDE },
    { field: 'organizationId', relation: 'organization', resource: 'organizations' },
    { field: 'providerId', relation: 'provider', resource: 'payment-providers' },
    { field: 'subscriptionId', relation: 'subscription', resource: 'subscriptions' },
    { field: 'bookingId', relation: 'booking', resource: 'bookings' },
  ],
  'user-profiles': [{ field: 'userId', relation: 'user', resource: 'users', nested: USER_INCLUDE }],
  'user-preferences': [
    { field: 'userId', relation: 'user', resource: 'users', nested: USER_INCLUDE },
  ],
  'ledger-accounts': [
    { field: 'ownerUserId', relation: 'ownerUserId', resource: 'users', nested: USER_INCLUDE },
  ],
};

const JSON_FIELDS = new Set([
  'metadata',
  'equipment',
  'rules',
  'ruleSnapshot',
  'evidenceMediaIds',
  'features',
  'entries',
  'profile',
  'roles',
  'preferences',
]);

const BOOLEAN_FIELDS = new Set([
  'marketingOptIn',
  'notifyEmail',
  'notifySms',
  'cancelAtPeriodEnd',
  'enabled',
  'hidden',
  'ownerPublicConsent',
  'booleanValue',
]);

const ENUM_FIELDS = new Set([
  'status',
  'role',
  'kind',
  'type',
  'action',
  'category',
  'visibility',
  'direction',
  'audience',
  'purpose',
  'channel',
  'method',
  'moderationStatus',
  'subscriberType',
  'ownerType',
  'difficulty',
  'billingInterval',
  'valueType',
  'sharingMode',
  'targetType',
  'fromStatus',
  'toStatus',
]);

const DATETIME_FIELDS = new Set([
  'createdAt',
  'updatedAt',
  'startsAt',
  'endsAt',
  'joinedAt',
  'invitedAt',
  'removedAt',
  'expiresAt',
  'lastUsedAt',
  'lastLoginAt',
  'verifiedAt',
  'publishedAt',
  'archivedAt',
  'recordedAt',
  'checkedInAt',
  'lastTriggeredAt',
  'availableAt',
  'finalizedAt',
  'assignedAt',
  'revokedAt',
  'grantedAt',
  'pausedAt',
  'resumedAt',
  'enabledAt',
  'disabledAt',
  'startedAt',
  'endedAt',
  'acknowledgedAt',
  'canceledAt',
  'confirmedAt',
  'reservedAt',
  'periodStart',
  'periodEnd',
  'currentPeriodStart',
  'currentPeriodEnd',
  'effectiveFrom',
  'effectiveTo',
  'emailVerifiedAt',
  'phoneVerifiedAt',
  'moderatedAt',
  'reviewedAt',
  'resolvedAt',
  'paidAt',
]);

const LONGTEXT_FIELDS = new Set([
  'description',
  'body',
  'caption',
  'bio',
  'summary',
  'reason',
  'resolutionNote',
  'rejectionReason',
  'userAgent',
]);

export function relationBindings(resource: AdminResourceDefinition): AdminRelationBinding[] {
  if (RELATION_OVERRIDES[resource.key]) {
    return RELATION_OVERRIDES[resource.key] ?? [];
  }
  const fields = new Set([
    ...resource.listFields,
    ...(resource.createFields ?? []),
    ...(resource.updateFields ?? []),
    resource.idField,
  ]);
  const bindings: AdminRelationBinding[] = [];
  for (const field of fields) {
    const mapped = RELATION_BY_FIELD[field];
    if (!mapped) {
      continue;
    }
    if (resource.key === 'users' && field === 'userId') {
      continue;
    }
    bindings.push({ field, ...mapped });
  }
  if (resource.key === 'user-roles' || resource.key === 'user-sessions') {
    bindings.push({ field: 'userId', relation: 'user', resource: 'users', nested: USER_INCLUDE });
  }
  return uniqueBindings(bindings);
}

export function fieldKind(field: string): AdminFieldKind {
  if (field === 'id') {
    return 'id';
  }
  if (RELATION_BY_FIELD[field] || field.endsWith('UserId')) {
    return 'relation';
  }
  if (field.endsWith('Id')) {
    return 'id';
  }
  if (field.endsWith('MinorUnits')) {
    return 'money';
  }
  if (DATETIME_FIELDS.has(field) || field.endsWith('At')) {
    return 'datetime';
  }
  if (field === 'latitude' || field === 'longitude') {
    return 'coordinates';
  }
  if (BOOLEAN_FIELDS.has(field)) {
    return 'boolean';
  }
  if (ENUM_FIELDS.has(field)) {
    return 'enum';
  }
  if (JSON_FIELDS.has(field)) {
    return 'json';
  }
  if (LONGTEXT_FIELDS.has(field)) {
    return 'longtext';
  }
  if (field === 'rating' || field === 'capacity' || field === 'sortOrder' || field === 'attempts') {
    return 'number';
  }
  return 'text';
}

export function fieldMetaFor(resource: AdminResourceDefinition, field: string): AdminFieldMeta {
  const kind = field === resource.idField ? 'id' : fieldKind(field);
  const relation = relationBindings(resource).find((entry) => entry.field === field);
  return {
    key: field,
    kind: relation ? 'relation' : kind,
    ...(relation ? { relationResource: relation.resource } : {}),
    ...(kind === 'money' ? { currencyField: 'currency' } : {}),
    defaultVisible: defaultVisible(resource, field, relation ? 'relation' : kind),
  };
}

export function defaultColumns(resource: AdminResourceDefinition): string[] {
  const fields = resource.listFields.map((field) => fieldMetaFor(resource, field));
  const visible = fields.filter((field) => field.defaultVisible).map((field) => field.key);
  return visible.length > 0 ? visible : resource.listFields.slice(0, 4);
}

export function allFieldMeta(resource: AdminResourceDefinition): AdminFieldMeta[] {
  const keys = new Set([
    resource.idField,
    ...resource.listFields,
    ...(resource.createFields ?? []),
    ...(resource.updateFields ?? []),
  ]);
  return [...keys].map((field) => fieldMetaFor(resource, field));
}

function defaultVisible(
  resource: AdminResourceDefinition,
  field: string,
  kind: AdminFieldKind,
): boolean {
  if (kind === 'json' || kind === 'id') {
    return false;
  }
  if (kind === 'relation') {
    return true;
  }
  if (field === 'slug' && resource.listFields.includes('name')) {
    return false;
  }
  return true;
}

function uniqueBindings(bindings: AdminRelationBinding[]): AdminRelationBinding[] {
  const seen = new Set<string>();
  const output: AdminRelationBinding[] = [];
  for (const binding of bindings) {
    if (seen.has(binding.field)) {
      continue;
    }
    seen.add(binding.field);
    output.push(binding);
  }
  return output;
}
