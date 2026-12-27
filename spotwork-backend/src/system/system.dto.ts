export class HealthDto {
  status: 'ok';
}

export class SystemStatusDto {
  apiVersion: string;
  nodeVersion: string;
  uptimeSeconds: number;
  memoryMb: number;
  databaseVersion: string;
  databaseLatencyMs: number;
  databaseSizeMb: number;
  latestMigration: string | null;
  /** False means invitations and password resets are written to a local folder. */
  mailConfigured: boolean;
  mfaEnforced: boolean;
}
