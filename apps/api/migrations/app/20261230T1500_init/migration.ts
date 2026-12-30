#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/7d8e84c26a130621ea6594218c6c281260333c3103688466672d2c808df601b2/contract';
import endContract from '../../snapshots/7d8e84c26a130621ea6594218c6c281260333c3103688466672d2c808df601b2/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  checkExpression,
  col,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'case',
        columns: [
          col('amount', 'numeric(14,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('asset', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('clientId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('createdById', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('currency', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('deskId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('feeAmount', 'numeric(14,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('feePct', 'numeric(5,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 5, scale: 2 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('requestId', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('seq', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('side', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('status', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('teamId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['seq']),
          checkExpression('case_asset_check_c6d28146', sql`"asset" IN ('BTC', 'ETH', 'USDC')`),
          checkExpression('case_side_check_bd9cf7b6', sql`"side" IN ('BUY', 'SELL')`),
          checkExpression(
            'case_status_check_85881694',
            sql`"status" IN ('PENDING', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'case_event',
        columns: [
          col('at', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('byId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('caseSeq', 'int8', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('note', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('seq', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('type', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['seq']),
          checkExpression(
            'case_event_type_check_03d0dc8d',
            sql`"type" IN ('CREATED', 'APPROVED', 'REJECTED', 'SETTLED', 'CANCELLED')`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'client',
        columns: [
          col('consentExpiresOn', 'date', {
            notNull: true,
            codecRef: { codecId: 'pg/date-string@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('jurisdiction', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('teamId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'desk',
        columns: [
          col('currencies', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('cutoff', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('feeTiers', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('hasAgreement', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('max', 'numeric(14,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('min', 'numeric(14,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('openLimit', 'numeric(14,2)', {
            notNull: true,
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 14, scale: 2 } },
          }),
          col('perimeter', 'text[]', {
            notNull: true,
            codecRef: { codecId: 'pg/text@1', many: true },
          }),
          col('timezone', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression(
            'desk_currencies_elem_not_null_c2335c3c',
            sql`array_position("currencies", NULL) IS NULL`,
          ),
          checkExpression(
            'desk_perimeter_elem_not_null_bb639da7',
            sql`array_position("perimeter", NULL) IS NULL`,
          ),
        ],
      }),
      this.createTable({
        schema: 'public',
        table: 'session',
        columns: [
          col('signedInAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('tokenHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('userId', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['tokenHash'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'sign_in_attempt',
        columns: [
          col('address', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('at', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('seq', 'BIGSERIAL', { notNull: true, codecRef: { codecId: 'pg/int8number@1' } }),
          col('succeeded', 'bool', { notNull: true, codecRef: { codecId: 'pg/bool@1' } }),
        ],
        constraints: [primaryKey(['seq'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'team',
        columns: [
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'user',
        columns: [
          col('email', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('passwordHash', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('role', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('teamId', 'text', { codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [
          primaryKey(['id']),
          checkExpression('user_email_lower_case_9b410a78', sql`email = lower(email)`),
          checkExpression(
            'user_role_check_c957daba',
            sql`"role" IN ('TRADER', 'APPROVER', 'ADMIN')`,
          ),
        ],
      }),
      this.addUnique({
        schema: 'public',
        table: 'case',
        constraint: 'case_createdById_requestId_key',
        columns: ['createdById', 'requestId'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'case',
        constraint: 'case_id_key',
        columns: ['id'],
      }),
      this.addUnique({
        schema: 'public',
        table: 'user',
        constraint: 'user_email_key',
        columns: ['email'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'case',
        index: 'case_clientId_idx_153a9a49',
        columns: ['clientId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'case',
        index: 'case_deskId_currency_status_idx_436e6e43',
        columns: ['deskId', 'currency', 'status'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'case',
        index: 'case_teamId_createdAt_seq_idx_5246519e',
        columns: ['teamId', 'createdAt', 'seq'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'case_event',
        index: 'case_event_byId_idx_222f39eb',
        columns: ['byId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'case_event',
        index: 'case_event_caseSeq_seq_idx_e175a1fa',
        columns: ['caseSeq', 'seq'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'client',
        index: 'client_teamId_idx_f2b72ab3',
        columns: ['teamId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'session',
        index: 'session_userId_idx_a489d58a',
        columns: ['userId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'sign_in_attempt',
        index: 'sign_in_attempt_address_at_idx_6b2164f9',
        columns: ['address', 'at'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user',
        index: 'user_teamId_idx_f2b72ab3',
        columns: ['teamId'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case',
        foreignKey: {
          name: 'case_clientId_fkey',
          columns: ['clientId'],
          references: { schema: 'public', table: 'client', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case',
        foreignKey: {
          name: 'case_createdById_fkey',
          columns: ['createdById'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case',
        foreignKey: {
          name: 'case_deskId_fkey',
          columns: ['deskId'],
          references: { schema: 'public', table: 'desk', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case',
        foreignKey: {
          name: 'case_teamId_fkey',
          columns: ['teamId'],
          references: { schema: 'public', table: 'team', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case_event',
        foreignKey: {
          name: 'case_event_byId_fkey',
          columns: ['byId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'case_event',
        foreignKey: {
          name: 'case_event_caseSeq_fkey',
          columns: ['caseSeq'],
          references: { schema: 'public', table: 'case', columns: ['seq'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'client',
        foreignKey: {
          name: 'client_teamId_fkey',
          columns: ['teamId'],
          references: { schema: 'public', table: 'team', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'session',
        foreignKey: {
          name: 'session_userId_fkey',
          columns: ['userId'],
          references: { schema: 'public', table: 'user', columns: ['id'] },
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'user',
        foreignKey: {
          name: 'user_teamId_fkey',
          columns: ['teamId'],
          references: { schema: 'public', table: 'team', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
