-- CreateEnum
CREATE TYPE "LocationConsentStatus" AS ENUM ('GRANTED', 'PAUSED', 'REVOKED');

-- CreateEnum
CREATE TYPE "LocationSharingMode" AS ENUM ('LIVE', 'PAUSED');

-- CreateEnum
CREATE TYPE "LocationConsentAction" AS ENUM ('GRANTED', 'PAUSED', 'RESUMED', 'REVOKED');

-- CreateEnum
CREATE TYPE "CheckpointCheckinMethod" AS ENUM ('MANUAL', 'PROXIMITY');

-- CreateEnum
CREATE TYPE "GeofenceRuleKind" AS ENUM ('CIRCULAR', 'ROUTE_DEVIATION');

-- CreateEnum
CREATE TYPE "LocationAlertType" AS ENUM ('GEOFENCE_EXIT', 'ROUTE_DEVIATION', 'STALE_SIGNAL');

-- CreateEnum
CREATE TYPE "LocationAlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'TOUR_GROUP_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_GROUP_ENDED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_CONSENT_GRANTED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_CONSENT_PAUSED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_CONSENT_RESUMED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_CONSENT_REVOKED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_HISTORY_DELETED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_HISTORY_PURGED';
ALTER TYPE "AuditAction" ADD VALUE 'CHECKPOINT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'CHECKPOINT_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'CHECKPOINT_CHECKED_IN';
ALTER TYPE "AuditAction" ADD VALUE 'GEOFENCE_RULE_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'GEOFENCE_RULE_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'LOCATION_ALERT_ACKNOWLEDGED';

-- CreateTable
CREATE TABLE "location_consents" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "LocationConsentStatus" NOT NULL DEFAULT 'REVOKED',
    "sharing_mode" "LocationSharingMode" NOT NULL DEFAULT 'PAUSED',
    "granted_at" TIMESTAMPTZ(3),
    "paused_at" TIMESTAMPTZ(3),
    "resumed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "location_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_consent_events" (
    "id" UUID NOT NULL,
    "consent_id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" "LocationConsentAction" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "location_consent_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member_current_locations" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "accuracy_meters" DECIMAL(8,2),
    "heading_degrees" DECIMAL(6,2),
    "speed_mps" DECIMAL(8,3),
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "server_received_at" TIMESTAMPTZ(3) NOT NULL,
    "client_event_id" TEXT NOT NULL,
    "sequence" INTEGER,
    "location" geography(Point,4326),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "member_current_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_history" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "accuracy_meters" DECIMAL(8,2),
    "heading_degrees" DECIMAL(6,2),
    "speed_mps" DECIMAL(8,3),
    "recorded_at" TIMESTAMPTZ(3) NOT NULL,
    "server_received_at" TIMESTAMPTZ(3) NOT NULL,
    "client_event_id" TEXT NOT NULL,
    "sequence" INTEGER,
    "location" geography(Point,4326),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "location_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_group_checkpoints" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "tour_stop_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "radius_meters" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "location" geography(Point,4326),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_group_checkpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "checkpoint_checkins" (
    "id" UUID NOT NULL,
    "checkpoint_id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "method" "CheckpointCheckinMethod" NOT NULL,
    "latitude" DECIMAL(9,6),
    "longitude" DECIMAL(9,6),
    "distance_meters" DECIMAL(10,2),
    "checked_in_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "checkpoint_checkins_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geofence_rules" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "kind" "GeofenceRuleKind" NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "center_latitude" DECIMAL(9,6),
    "center_longitude" DECIMAL(9,6),
    "radius_meters" INTEGER,
    "deviation_threshold_meters" INTEGER,
    "cooldown_seconds" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "geofence_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "location_alerts" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "geofence_rule_id" UUID,
    "type" "LocationAlertType" NOT NULL,
    "status" "LocationAlertStatus" NOT NULL DEFAULT 'OPEN',
    "acknowledged_by_user_id" UUID,
    "acknowledged_at" TIMESTAMPTZ(3),
    "last_triggered_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "location_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "location_consents_user_id_status_idx" ON "location_consents"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "location_consents_tour_group_id_user_id_key" ON "location_consents"("tour_group_id", "user_id");

-- CreateIndex
CREATE INDEX "location_consent_events_consent_id_created_at_idx" ON "location_consent_events"("consent_id", "created_at");

-- CreateIndex
CREATE INDEX "location_consent_events_tour_group_id_user_id_created_at_idx" ON "location_consent_events"("tour_group_id", "user_id", "created_at");

-- CreateIndex
CREATE INDEX "member_current_locations_tour_group_id_recorded_at_idx" ON "member_current_locations"("tour_group_id", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "member_current_locations_tour_group_id_user_id_key" ON "member_current_locations"("tour_group_id", "user_id");

-- CreateIndex
CREATE INDEX "location_history_tour_group_id_user_id_recorded_at_idx" ON "location_history"("tour_group_id", "user_id", "recorded_at");

-- CreateIndex
CREATE INDEX "location_history_recorded_at_idx" ON "location_history"("recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "location_history_tour_group_id_user_id_client_event_id_key" ON "location_history"("tour_group_id", "user_id", "client_event_id");

-- CreateIndex
CREATE INDEX "tour_group_checkpoints_tour_group_id_sort_order_idx" ON "tour_group_checkpoints"("tour_group_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "tour_group_checkpoints_tour_group_id_sort_order_key" ON "tour_group_checkpoints"("tour_group_id", "sort_order");

-- CreateIndex
CREATE INDEX "checkpoint_checkins_tour_group_id_checked_in_at_idx" ON "checkpoint_checkins"("tour_group_id", "checked_in_at");

-- CreateIndex
CREATE UNIQUE INDEX "checkpoint_checkins_checkpoint_id_user_id_key" ON "checkpoint_checkins"("checkpoint_id", "user_id");

-- CreateIndex
CREATE INDEX "geofence_rules_tour_group_id_enabled_idx" ON "geofence_rules"("tour_group_id", "enabled");

-- CreateIndex
CREATE INDEX "location_alerts_tour_group_id_status_last_triggered_at_idx" ON "location_alerts"("tour_group_id", "status", "last_triggered_at");

-- CreateIndex
CREATE INDEX "location_alerts_tour_group_id_user_id_type_last_triggered_a_idx" ON "location_alerts"("tour_group_id", "user_id", "type", "last_triggered_at");

-- AddForeignKey
ALTER TABLE "location_consents" ADD CONSTRAINT "location_consents_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_consents" ADD CONSTRAINT "location_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_consent_events" ADD CONSTRAINT "location_consent_events_consent_id_fkey" FOREIGN KEY ("consent_id") REFERENCES "location_consents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_consent_events" ADD CONSTRAINT "location_consent_events_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_consent_events" ADD CONSTRAINT "location_consent_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_current_locations" ADD CONSTRAINT "member_current_locations_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member_current_locations" ADD CONSTRAINT "member_current_locations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_history" ADD CONSTRAINT "location_history_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_history" ADD CONSTRAINT "location_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_checkpoints" ADD CONSTRAINT "tour_group_checkpoints_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_checkpoints" ADD CONSTRAINT "tour_group_checkpoints_tour_stop_id_fkey" FOREIGN KEY ("tour_stop_id") REFERENCES "tour_stops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_checkpoints" ADD CONSTRAINT "tour_group_checkpoints_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkpoint_checkins" ADD CONSTRAINT "checkpoint_checkins_checkpoint_id_fkey" FOREIGN KEY ("checkpoint_id") REFERENCES "tour_group_checkpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkpoint_checkins" ADD CONSTRAINT "checkpoint_checkins_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "checkpoint_checkins" ADD CONSTRAINT "checkpoint_checkins_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofence_rules" ADD CONSTRAINT "geofence_rules_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geofence_rules" ADD CONSTRAINT "geofence_rules_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_alerts" ADD CONSTRAINT "location_alerts_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_alerts" ADD CONSTRAINT "location_alerts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_alerts" ADD CONSTRAINT "location_alerts_geofence_rule_id_fkey" FOREIGN KEY ("geofence_rule_id") REFERENCES "geofence_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_alerts" ADD CONSTRAINT "location_alerts_acknowledged_by_user_id_fkey" FOREIGN KEY ("acknowledged_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "member_current_locations"
  ADD CONSTRAINT "member_current_locations_lat_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
  ADD CONSTRAINT "member_current_locations_lng_check" CHECK ("longitude" >= -180 AND "longitude" <= 180);

ALTER TABLE "location_history"
  ADD CONSTRAINT "location_history_lat_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
  ADD CONSTRAINT "location_history_lng_check" CHECK ("longitude" >= -180 AND "longitude" <= 180);

ALTER TABLE "tour_group_checkpoints"
  ADD CONSTRAINT "tour_group_checkpoints_lat_check" CHECK ("latitude" >= -90 AND "latitude" <= 90),
  ADD CONSTRAINT "tour_group_checkpoints_lng_check" CHECK ("longitude" >= -180 AND "longitude" <= 180),
  ADD CONSTRAINT "tour_group_checkpoints_radius_check" CHECK ("radius_meters" > 0);

ALTER TABLE "geofence_rules"
  ADD CONSTRAINT "geofence_rules_cooldown_check" CHECK ("cooldown_seconds" >= 0);

CREATE INDEX "member_current_locations_location_gix" ON "member_current_locations" USING GIST ("location");
CREATE INDEX "location_history_location_gix" ON "location_history" USING GIST ("location");
CREATE INDEX "tour_group_checkpoints_location_gix" ON "tour_group_checkpoints" USING GIST ("location");
