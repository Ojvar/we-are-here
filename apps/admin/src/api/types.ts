export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  sessionFamilyId: string;
  mustChangePassword?: boolean;
}

export interface UserMe {
  id: string;
  email: string | null;
  status: string;
  mustChangePassword?: boolean;
  roles: string[];
  profile: {
    displayName: string;
  };
}

export interface AdminMe {
  userId: string;
  roles: string[];
  platformAdmin: boolean;
  supportAgent: boolean;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    status: string;
    role: string;
  }>;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DashboardSummary {
  scope: string;
  organizationId: string | null;
  generatedAt: string;
  health: {
    status: string;
    checks: Array<{ name: string; status: string }>;
  };
  counts: {
    activeUsers: number;
    organizations: number;
    publishedTours: number;
    activeOrInProgressGroups: number;
    openComplaints: number;
    pendingMemoryApprovals: number;
    bookingsByStatus: Record<string, number>;
    subscriptionsByStatus: Record<string, number>;
  };
  finance: {
    succeededPaymentsMinorUnits: Array<{ currency: string; amountMinorUnits: string }>;
    succeededRefundsMinorUnits: Array<{ currency: string; amountMinorUnits: string }>;
    ledgerRevenueMinorUnits: Array<{ currency: string; amountMinorUnits: string }>;
  };
}

export interface AdminUserSummary {
  id: string;
  email: string | null;
  status: string;
  displayName: string | null;
  roles: string[];
}

export interface AdminOrganization {
  id: string;
  name: string;
  slug: string;
  status: string;
  verifiedAt: string | null;
}

export interface AdminTour {
  id: string;
  title: string;
  status: string;
  organizationId: string | null;
  priceMinorUnits: string;
  currency: string;
}

export interface AdminSubscription {
  id: string;
  planCode: string;
  status: string;
  organizationId: string | null;
  priceMinorUnits: string;
  currency: string;
}

export interface AdminComplaint {
  id: string;
  status: string;
  category: string;
  targetType: string;
  description: string;
}

export interface AdminMemory {
  id: string;
  caption: string | null;
  moderationStatus: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  actorUserId: string | null;
  createdAt: string;
}

export interface ApiErrorBody {
  message?: string | string[];
  code?: string;
}
