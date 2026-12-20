-- CreateEnum
CREATE TYPE "PlanAudience" AS ENUM ('TOUR_LEADER', 'ORGANIZATION', 'BOTH');

-- CreateEnum
CREATE TYPE "PlanBillingInterval" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateEnum
CREATE TYPE "PlanStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "PlanFeatureValueType" AS ENUM ('BOOLEAN', 'INTEGER', 'STRING');

-- CreateEnum
CREATE TYPE "SubscriptionSubscriberType" AS ENUM ('TOUR_LEADER', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'PAST_DUE', 'CANCELED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "SubscriptionHistoryAction" AS ENUM ('CREATED', 'ACTIVATED', 'UPGRADED', 'RENEWED', 'CANCELED', 'EXPIRED', 'PAYMENT_FAILED');

-- CreateEnum
CREATE TYPE "PaymentProviderCode" AS ENUM ('MOCK_IR', 'MOCK_INTL', 'ZARINPAL', 'IDPAY', 'STRIPE');

-- CreateEnum
CREATE TYPE "PaymentProviderStatus" AS ENUM ('ACTIVE', 'DISABLED');

-- CreateEnum
CREATE TYPE "PaymentPurpose" AS ENUM ('SUBSCRIPTION', 'LEADER_EARNING');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'REQUIRES_ACTION', 'SUCCEEDED', 'FAILED', 'CANCELED', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentTransactionType" AS ENUM ('CHECKOUT_CREATED', 'CALLBACK_RECEIVED', 'VERIFY_SUCCEEDED', 'VERIFY_FAILED', 'REFUND');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "CommissionRuleStatus" AS ENUM ('DRAFT', 'ACTIVE', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "LedgerAccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "LedgerEntryStatus" AS ENUM ('FINALIZED');

-- CreateEnum
CREATE TYPE "LedgerJournalStatus" AS ENUM ('FINALIZED', 'REVERSED');

-- CreateEnum
CREATE TYPE "PayoutRequestStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'PAID', 'CANCELED');

-- CreateEnum
CREATE TYPE "LeaderEarningStatus" AS ENUM ('PENDING_HOLD', 'AVAILABLE', 'REVERSED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'PLAN_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'PLAN_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'PLAN_FEATURE_UPSERTED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBSCRIPTION_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBSCRIPTION_ACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBSCRIPTION_UPGRADED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBSCRIPTION_CANCELED';
ALTER TYPE "AuditAction" ADD VALUE 'SUBSCRIPTION_RENEWED';
ALTER TYPE "AuditAction" ADD VALUE 'PAYMENT_CHECKOUT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'PAYMENT_CALLBACK_PROCESSED';
ALTER TYPE "AuditAction" ADD VALUE 'PAYMENT_REFUNDED';
ALTER TYPE "AuditAction" ADD VALUE 'COMMISSION_RULE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'COMMISSION_RULE_SUPERSEDED';
ALTER TYPE "AuditAction" ADD VALUE 'LEDGER_JOURNAL_POSTED';
ALTER TYPE "AuditAction" ADD VALUE 'LEDGER_JOURNAL_REVERSED';
ALTER TYPE "AuditAction" ADD VALUE 'PAYOUT_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'PAYOUT_STATUS_CHANGED';
ALTER TYPE "AuditAction" ADD VALUE 'LEADER_EARNING_RECORDED';

-- CreateTable
CREATE TABLE "plans" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "audience" "PlanAudience" NOT NULL,
    "billing_interval" "PlanBillingInterval" NOT NULL,
    "price_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "PlanStatus" NOT NULL DEFAULT 'DRAFT',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_features" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "feature_key" TEXT NOT NULL,
    "value_type" "PlanFeatureValueType" NOT NULL,
    "boolean_value" BOOLEAN,
    "integer_value" BIGINT,
    "string_value" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "plan_features_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscriptions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "subscriber_type" "SubscriptionSubscriberType" NOT NULL,
    "subscriber_user_id" UUID,
    "organization_id" UUID,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'PENDING',
    "current_period_start" TIMESTAMPTZ(3),
    "current_period_end" TIMESTAMPTZ(3),
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "canceled_at" TIMESTAMPTZ(3),
    "activated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "period_start" TIMESTAMPTZ(3) NOT NULL,
    "period_end" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_history" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "action" "SubscriptionHistoryAction" NOT NULL,
    "from_status" "SubscriptionStatus",
    "to_status" "SubscriptionStatus" NOT NULL,
    "from_plan_id" UUID,
    "to_plan_id" UUID,
    "actor_user_id" UUID,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_providers" (
    "id" UUID NOT NULL,
    "code" "PaymentProviderCode" NOT NULL,
    "market" TEXT NOT NULL,
    "status" "PaymentProviderStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "payer_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "subscription_id" UUID,
    "leader_user_id" UUID,
    "purpose" "PaymentPurpose" NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "idempotency_key" TEXT NOT NULL,
    "provider_checkout_id" TEXT,
    "checkout_url" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "provider_transaction_id" TEXT,
    "type" "PaymentTransactionType" NOT NULL,
    "status" "PaymentStatus" NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "payload_hash" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "provider_refund_id" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "CommissionRuleStatus" NOT NULL DEFAULT 'DRAFT',
    "percent_bps" INTEGER NOT NULL,
    "fixed_fee_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "effective_from" TIMESTAMPTZ(3) NOT NULL,
    "effective_to" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_transactions" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "commission_rule_id" UUID NOT NULL,
    "leader_user_id" UUID NOT NULL,
    "rule_snapshot" JSONB NOT NULL,
    "gross_amount_minor_units" BIGINT NOT NULL,
    "commission_amount_minor_units" BIGINT NOT NULL,
    "net_amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commission_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_accounts" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LedgerAccountType" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "owner_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_journals" (
    "id" UUID NOT NULL,
    "status" "LedgerJournalStatus" NOT NULL DEFAULT 'FINALIZED',
    "currency" CHAR(3) NOT NULL,
    "description" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "payment_id" UUID,
    "refund_id" UUID,
    "payout_request_id" UUID,
    "commission_transaction_id" UUID,
    "reverses_journal_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finalized_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_journals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_ledger" (
    "id" UUID NOT NULL,
    "journal_id" UUID NOT NULL,
    "account_id" UUID NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "LedgerEntryStatus" NOT NULL DEFAULT 'FINALIZED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financial_ledger_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leader_balances" (
    "id" UUID NOT NULL,
    "leader_user_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "pending_minor_units" BIGINT NOT NULL DEFAULT 0,
    "available_minor_units" BIGINT NOT NULL DEFAULT 0,
    "reserved_minor_units" BIGINT NOT NULL DEFAULT 0,
    "paid_out_minor_units" BIGINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leader_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leader_earnings" (
    "id" UUID NOT NULL,
    "leader_user_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "commission_transaction_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "net_amount_minor_units" BIGINT NOT NULL,
    "status" "LeaderEarningStatus" NOT NULL DEFAULT 'PENDING_HOLD',
    "available_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "leader_earnings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_requests" (
    "id" UUID NOT NULL,
    "leader_user_id" UUID NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "PayoutRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "idempotency_key" TEXT NOT NULL,
    "rejection_reason" TEXT,
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "paid_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payout_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plans_code_key" ON "plans"("code");

-- CreateIndex
CREATE INDEX "plans_status_audience_idx" ON "plans"("status", "audience");

-- CreateIndex
CREATE INDEX "plan_features_feature_key_idx" ON "plan_features"("feature_key");

-- CreateIndex
CREATE UNIQUE INDEX "plan_features_plan_id_feature_key_key" ON "plan_features"("plan_id", "feature_key");

-- CreateIndex
CREATE INDEX "subscriptions_subscriber_user_id_status_idx" ON "subscriptions"("subscriber_user_id", "status");

-- CreateIndex
CREATE INDEX "subscriptions_organization_id_status_idx" ON "subscriptions"("organization_id", "status");

-- CreateIndex
CREATE INDEX "subscriptions_plan_id_status_idx" ON "subscriptions"("plan_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_payment_id_key" ON "subscription_payments"("payment_id");

-- CreateIndex
CREATE INDEX "subscription_payments_subscription_id_created_at_idx" ON "subscription_payments"("subscription_id", "created_at");

-- CreateIndex
CREATE INDEX "subscription_history_subscription_id_created_at_idx" ON "subscription_history"("subscription_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_providers_code_key" ON "payment_providers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_checkout_id_key" ON "payments"("provider_checkout_id");

-- CreateIndex
CREATE INDEX "payments_payer_user_id_created_at_idx" ON "payments"("payer_user_id", "created_at");

-- CreateIndex
CREATE INDEX "payments_status_created_at_idx" ON "payments"("status", "created_at");

-- CreateIndex
CREATE INDEX "payments_subscription_id_idx" ON "payments"("subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_idempotency_key_key" ON "payment_transactions"("idempotency_key");

-- CreateIndex
CREATE INDEX "payment_transactions_payment_id_created_at_idx" ON "payment_transactions"("payment_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_provider_id_provider_transaction_id_key" ON "payment_transactions"("provider_id", "provider_transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_idempotency_key_key" ON "refunds"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_provider_refund_id_key" ON "refunds"("provider_refund_id");

-- CreateIndex
CREATE INDEX "refunds_payment_id_created_at_idx" ON "refunds"("payment_id", "created_at");

-- CreateIndex
CREATE INDEX "commission_rules_code_status_idx" ON "commission_rules"("code", "status");

-- CreateIndex
CREATE UNIQUE INDEX "commission_rules_code_version_key" ON "commission_rules"("code", "version");

-- CreateIndex
CREATE UNIQUE INDEX "commission_transactions_payment_id_key" ON "commission_transactions"("payment_id");

-- CreateIndex
CREATE INDEX "commission_transactions_leader_user_id_created_at_idx" ON "commission_transactions"("leader_user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_code_key" ON "ledger_accounts"("code");

-- CreateIndex
CREATE INDEX "ledger_accounts_type_currency_idx" ON "ledger_accounts"("type", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_journals_idempotency_key_key" ON "ledger_journals"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_journals_reverses_journal_id_key" ON "ledger_journals"("reverses_journal_id");

-- CreateIndex
CREATE INDEX "ledger_journals_payment_id_idx" ON "ledger_journals"("payment_id");

-- CreateIndex
CREATE INDEX "ledger_journals_created_at_idx" ON "ledger_journals"("created_at");

-- CreateIndex
CREATE INDEX "financial_ledger_journal_id_idx" ON "financial_ledger"("journal_id");

-- CreateIndex
CREATE INDEX "financial_ledger_account_id_created_at_idx" ON "financial_ledger"("account_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "leader_balances_leader_user_id_currency_key" ON "leader_balances"("leader_user_id", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "leader_earnings_payment_id_key" ON "leader_earnings"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "leader_earnings_commission_transaction_id_key" ON "leader_earnings"("commission_transaction_id");

-- CreateIndex
CREATE INDEX "leader_earnings_leader_user_id_status_available_at_idx" ON "leader_earnings"("leader_user_id", "status", "available_at");

-- CreateIndex
CREATE UNIQUE INDEX "payout_requests_idempotency_key_key" ON "payout_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "payout_requests_leader_user_id_status_idx" ON "payout_requests"("leader_user_id", "status");

-- CreateIndex
CREATE INDEX "payout_requests_status_created_at_idx" ON "payout_requests"("status", "created_at");

-- AddForeignKey
ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_subscriber_user_id_fkey" FOREIGN KEY ("subscriber_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_from_plan_id_fkey" FOREIGN KEY ("from_plan_id") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_to_plan_id_fkey" FOREIGN KEY ("to_plan_id") REFERENCES "plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "payment_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_payer_user_id_fkey" FOREIGN KEY ("payer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "payment_providers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_transactions" ADD CONSTRAINT "commission_transactions_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_transactions" ADD CONSTRAINT "commission_transactions_commission_rule_id_fkey" FOREIGN KEY ("commission_rule_id") REFERENCES "commission_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_transactions" ADD CONSTRAINT "commission_transactions_leader_user_id_fkey" FOREIGN KEY ("leader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_journals" ADD CONSTRAINT "ledger_journals_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_journals" ADD CONSTRAINT "ledger_journals_refund_id_fkey" FOREIGN KEY ("refund_id") REFERENCES "refunds"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_journals" ADD CONSTRAINT "ledger_journals_payout_request_id_fkey" FOREIGN KEY ("payout_request_id") REFERENCES "payout_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_journals" ADD CONSTRAINT "ledger_journals_commission_transaction_id_fkey" FOREIGN KEY ("commission_transaction_id") REFERENCES "commission_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_journals" ADD CONSTRAINT "ledger_journals_reverses_journal_id_fkey" FOREIGN KEY ("reverses_journal_id") REFERENCES "ledger_journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "ledger_journals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leader_balances" ADD CONSTRAINT "leader_balances_leader_user_id_fkey" FOREIGN KEY ("leader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leader_earnings" ADD CONSTRAINT "leader_earnings_leader_user_id_fkey" FOREIGN KEY ("leader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leader_earnings" ADD CONSTRAINT "leader_earnings_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leader_earnings" ADD CONSTRAINT "leader_earnings_commission_transaction_id_fkey" FOREIGN KEY ("commission_transaction_id") REFERENCES "commission_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_leader_user_id_fkey" FOREIGN KEY ("leader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Integrity checks
ALTER TABLE "plans" ADD CONSTRAINT "plans_price_minor_units_nonnegative" CHECK ("price_minor_units" >= 0);
ALTER TABLE "plans" ADD CONSTRAINT "plans_currency_iso" CHECK ("currency" ~ '^[A-Z]{3}$');

ALTER TABLE "plan_features" ADD CONSTRAINT "plan_features_value_shape" CHECK (
  ("value_type" = 'BOOLEAN' AND "boolean_value" IS NOT NULL AND "integer_value" IS NULL AND "string_value" IS NULL)
  OR ("value_type" = 'INTEGER' AND "integer_value" IS NOT NULL AND "boolean_value" IS NULL AND "string_value" IS NULL)
  OR ("value_type" = 'STRING' AND "string_value" IS NOT NULL AND "boolean_value" IS NULL AND "integer_value" IS NULL)
);

ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_subscriber_xor" CHECK (
  ("subscriber_type" = 'TOUR_LEADER' AND "subscriber_user_id" IS NOT NULL AND "organization_id" IS NULL)
  OR ("subscriber_type" = 'ORGANIZATION' AND "organization_id" IS NOT NULL AND "subscriber_user_id" IS NULL)
);

ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_amount_positive" CHECK ("amount_minor_units" > 0);

ALTER TABLE "payments" ADD CONSTRAINT "payments_amount_positive" CHECK ("amount_minor_units" > 0);
ALTER TABLE "payments" ADD CONSTRAINT "payments_currency_iso" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "payments" ADD CONSTRAINT "payments_purpose_refs" CHECK (
  ("purpose" = 'SUBSCRIPTION' AND "subscription_id" IS NOT NULL)
  OR ("purpose" = 'LEADER_EARNING' AND "leader_user_id" IS NOT NULL)
);

ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_amount_nonnegative" CHECK ("amount_minor_units" >= 0);

ALTER TABLE "refunds" ADD CONSTRAINT "refunds_amount_positive" CHECK ("amount_minor_units" > 0);

ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_percent_bps_range" CHECK ("percent_bps" >= 0 AND "percent_bps" <= 10000);
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_fixed_fee_nonnegative" CHECK ("fixed_fee_minor_units" >= 0);
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_version_positive" CHECK ("version" >= 1);

ALTER TABLE "commission_transactions" ADD CONSTRAINT "commission_transactions_amounts" CHECK (
  "gross_amount_minor_units" > 0
  AND "commission_amount_minor_units" >= 0
  AND "net_amount_minor_units" >= 0
  AND "commission_amount_minor_units" + "net_amount_minor_units" = "gross_amount_minor_units"
);

ALTER TABLE "financial_ledger" ADD CONSTRAINT "financial_ledger_amount_positive" CHECK ("amount_minor_units" > 0);

ALTER TABLE "leader_balances" ADD CONSTRAINT "leader_balances_nonnegative" CHECK (
  "pending_minor_units" >= 0
  AND "available_minor_units" >= 0
  AND "reserved_minor_units" >= 0
  AND "paid_out_minor_units" >= 0
);

ALTER TABLE "leader_earnings" ADD CONSTRAINT "leader_earnings_net_positive" CHECK ("net_amount_minor_units" > 0);

ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_amount_positive" CHECK ("amount_minor_units" > 0);

-- Finalized ledger rows are immutable. Corrections use compensating journals.
CREATE OR REPLACE FUNCTION prevent_financial_ledger_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'financial_ledger entries are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER financial_ledger_immutable
BEFORE UPDATE OR DELETE ON "financial_ledger"
FOR EACH ROW
EXECUTE FUNCTION prevent_financial_ledger_mutation();

CREATE OR REPLACE FUNCTION prevent_commission_transaction_mutation()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'commission_transactions are immutable';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER commission_transactions_immutable
BEFORE UPDATE OR DELETE ON "commission_transactions"
FOR EACH ROW
EXECUTE FUNCTION prevent_commission_transaction_mutation();

CREATE OR REPLACE FUNCTION prevent_commission_rule_mutation()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'commission_rules cannot be deleted';
  END IF;
  IF NEW."code" IS DISTINCT FROM OLD."code"
     OR NEW."version" IS DISTINCT FROM OLD."version"
     OR NEW."percent_bps" IS DISTINCT FROM OLD."percent_bps"
     OR NEW."fixed_fee_minor_units" IS DISTINCT FROM OLD."fixed_fee_minor_units"
     OR NEW."currency" IS DISTINCT FROM OLD."currency"
     OR NEW."effective_from" IS DISTINCT FROM OLD."effective_from" THEN
    RAISE EXCEPTION 'commission_rules versions are immutable; create a new version';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER commission_rules_version_immutable
BEFORE UPDATE OR DELETE ON "commission_rules"
FOR EACH ROW
EXECUTE FUNCTION prevent_commission_rule_mutation();

-- Sandbox provider registry. Live Zarinpal/IDPay/Stripe adapters are not bound in Phase 3.
INSERT INTO "payment_providers" ("id", "code", "market", "status", "created_at", "updated_at")
VALUES
  ('11111111-1111-4111-8111-111111111111', 'MOCK_IR', 'IR', 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('22222222-2222-4222-8222-222222222222', 'MOCK_INTL', 'INTL', 'ACTIVE', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
