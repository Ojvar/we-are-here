export interface LivenessResponse {
  status: 'ok';
  service: 'wearehere-api';
  timestamp: string;
}

export interface ReadinessCheck {
  name: 'postgresql' | 'redis';
  status: 'up' | 'down';
}

export interface ReadinessResponse {
  status: 'ok' | 'error';
  service: 'wearehere-api';
  timestamp: string;
  checks: ReadinessCheck[];
}
