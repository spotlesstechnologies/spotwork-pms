import { ApiProperty } from '@nestjs/swagger';

/** WARN: see to it soon. BAD: something does not work now. OFF: not used. */
export const CHECK_STATES = ['OK', 'WARN', 'BAD', 'OFF'] as const;

export class SystemCheckDto {
  name: string;
  @ApiProperty({ enum: CHECK_STATES, enumName: 'CheckState' })
  state: (typeof CHECK_STATES)[number];
  detail: string;
}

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
  checks: SystemCheckDto[];
}
