-- CreateEnum
CREATE TYPE "TourOwnerType" AS ENUM ('USER', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "TourStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TourDifficulty" AS ENUM ('EASY', 'MODERATE', 'HARD', 'EXPERT');

-- CreateEnum
CREATE TYPE "TourCategoryStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TourScheduleStatus" AS ENUM ('SCHEDULED', 'CANCELED');

-- CreateEnum
CREATE TYPE "TourMediaKind" AS ENUM ('COVER', 'GALLERY', 'ROUTE');

-- CreateEnum
CREATE TYPE "TourGroupStatus" AS ENUM ('DRAFT', 'OPEN', 'FULL', 'IN_PROGRESS', 'COMPLETED', 'CANCELED');

-- CreateEnum
CREATE TYPE "TourGroupLeaderRole" AS ENUM ('PRIMARY', 'CO_LEADER');

-- CreateEnum
CREATE TYPE "TourGroupMemberStatus" AS ENUM ('INVITED', 'ACTIVE', 'LEFT', 'REMOVED');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'RESERVED', 'CONFIRMED', 'CANCELED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'TOUR_CATEGORY_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_PUBLISHED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_GROUP_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_GROUP_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_GROUP_LEADER_ASSIGNED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_GROUP_MEMBER_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'BOOKING_RESERVED';
ALTER TYPE "AuditAction" ADD VALUE 'BOOKING_CONFIRMED';
ALTER TYPE "AuditAction" ADD VALUE 'BOOKING_CANCELED';

-- AlterEnum
ALTER TYPE "PaymentPurpose" ADD VALUE 'TOUR_BOOKING';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "booking_id" UUID;

-- CreateTable
CREATE TABLE "tour_categories" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "TourCategoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tours" (
    "id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "owner_type" "TourOwnerType" NOT NULL,
    "owner_user_id" UUID,
    "organization_id" UUID,
    "created_by_user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "TourStatus" NOT NULL DEFAULT 'DRAFT',
    "timezone" TEXT NOT NULL,
    "difficulty" "TourDifficulty" NOT NULL DEFAULT 'MODERATE',
    "duration_minutes" INTEGER NOT NULL,
    "price_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "default_capacity" INTEGER NOT NULL,
    "min_participants" INTEGER NOT NULL DEFAULT 1,
    "equipment" JSONB,
    "rules" TEXT,
    "meeting_latitude" DECIMAL(9,6) NOT NULL,
    "meeting_longitude" DECIMAL(9,6) NOT NULL,
    "meeting_address" TEXT NOT NULL,
    "meeting_label" TEXT,
    "meeting_point" geography(Point,4326),
    "published_at" TIMESTAMPTZ(3),
    "archived_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_schedules" (
    "id" UUID NOT NULL,
    "tour_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "status" "TourScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_stops" (
    "id" UUID NOT NULL,
    "tour_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "latitude" DECIMAL(9,6) NOT NULL,
    "longitude" DECIMAL(9,6) NOT NULL,
    "location" geography(Point,4326),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_stops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_media" (
    "id" UUID NOT NULL,
    "tour_id" UUID NOT NULL,
    "kind" "TourMediaKind" NOT NULL,
    "url" TEXT NOT NULL,
    "content_type" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tour_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_groups" (
    "id" UUID NOT NULL,
    "tour_id" UUID NOT NULL,
    "schedule_id" UUID,
    "title" TEXT NOT NULL,
    "status" "TourGroupStatus" NOT NULL DEFAULT 'DRAFT',
    "capacity" INTEGER NOT NULL,
    "reserved_seats" INTEGER NOT NULL DEFAULT 0,
    "confirmed_seats" INTEGER NOT NULL DEFAULT 0,
    "timezone" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_group_leaders" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "TourGroupLeaderRole" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tour_group_leaders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_group_members" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "booking_id" UUID,
    "status" "TourGroupMemberStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_group_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "tour_id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "booker_user_id" UUID NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "participant_count" INTEGER NOT NULL,
    "amount_minor_units" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "reserved_at" TIMESTAMPTZ(3),
    "confirmed_at" TIMESTAMPTZ(3),
    "canceled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_participants" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "user_id" UUID,
    "display_name" TEXT NOT NULL,
    "email" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_participants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "tour_categories_slug_key" ON "tour_categories"("slug");

-- CreateIndex
CREATE INDEX "tour_categories_status_sort_order_idx" ON "tour_categories"("status", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "tours_slug_key" ON "tours"("slug");

-- CreateIndex
CREATE INDEX "tours_status_category_id_idx" ON "tours"("status", "category_id");

-- CreateIndex
CREATE INDEX "tours_owner_user_id_status_idx" ON "tours"("owner_user_id", "status");

-- CreateIndex
CREATE INDEX "tours_organization_id_status_idx" ON "tours"("organization_id", "status");

-- CreateIndex
CREATE INDEX "tours_timezone_idx" ON "tours"("timezone");

-- CreateIndex
CREATE INDEX "tour_schedules_tour_id_starts_at_idx" ON "tour_schedules"("tour_id", "starts_at");

-- CreateIndex
CREATE INDEX "tour_schedules_starts_at_status_idx" ON "tour_schedules"("starts_at", "status");

-- CreateIndex
CREATE INDEX "tour_stops_tour_id_sort_order_idx" ON "tour_stops"("tour_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "tour_stops_tour_id_sort_order_key" ON "tour_stops"("tour_id", "sort_order");

-- CreateIndex
CREATE INDEX "tour_media_tour_id_sort_order_idx" ON "tour_media"("tour_id", "sort_order");

-- CreateIndex
CREATE INDEX "tour_groups_tour_id_status_idx" ON "tour_groups"("tour_id", "status");

-- CreateIndex
CREATE INDEX "tour_groups_starts_at_status_idx" ON "tour_groups"("starts_at", "status");

-- CreateIndex
CREATE INDEX "tour_group_leaders_user_id_idx" ON "tour_group_leaders"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "tour_group_leaders_tour_group_id_user_id_key" ON "tour_group_leaders"("tour_group_id", "user_id");

-- CreateIndex
CREATE INDEX "tour_group_members_user_id_status_idx" ON "tour_group_members"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "tour_group_members_tour_group_id_user_id_key" ON "tour_group_members"("tour_group_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_idempotency_key_key" ON "bookings"("idempotency_key");

-- CreateIndex
CREATE INDEX "bookings_booker_user_id_created_at_idx" ON "bookings"("booker_user_id", "created_at");

-- CreateIndex
CREATE INDEX "bookings_tour_group_id_status_idx" ON "bookings"("tour_group_id", "status");

-- CreateIndex
CREATE INDEX "bookings_tour_id_status_idx" ON "bookings"("tour_id", "status");

-- CreateIndex
CREATE INDEX "booking_participants_booking_id_idx" ON "booking_participants"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_booking_id_key" ON "payments"("booking_id");

-- CreateIndex
CREATE INDEX "payments_booking_id_idx" ON "payments"("booking_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tours" ADD CONSTRAINT "tours_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "tour_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tours" ADD CONSTRAINT "tours_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tours" ADD CONSTRAINT "tours_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tours" ADD CONSTRAINT "tours_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_schedules" ADD CONSTRAINT "tour_schedules_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_stops" ADD CONSTRAINT "tour_stops_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_media" ADD CONSTRAINT "tour_media_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_groups" ADD CONSTRAINT "tour_groups_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_groups" ADD CONSTRAINT "tour_groups_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "tour_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_leaders" ADD CONSTRAINT "tour_group_leaders_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_leaders" ADD CONSTRAINT "tour_group_leaders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_members" ADD CONSTRAINT "tour_group_members_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_members" ADD CONSTRAINT "tour_group_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_group_members" ADD CONSTRAINT "tour_group_members_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_booker_user_id_fkey" FOREIGN KEY ("booker_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_participants" ADD CONSTRAINT "booking_participants_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Allow tour booking payments while preserving Phase 3 purpose references
ALTER TABLE "payments" DROP CONSTRAINT "payments_purpose_refs";
ALTER TABLE "payments" ADD CONSTRAINT "payments_purpose_refs" CHECK (
  ("purpose" = 'SUBSCRIPTION' AND "subscription_id" IS NOT NULL)
  OR ("purpose" = 'LEADER_EARNING' AND "leader_user_id" IS NOT NULL)
  OR ("purpose" = 'TOUR_BOOKING' AND "booking_id" IS NOT NULL AND "leader_user_id" IS NOT NULL)
);

-- Capacity, ownership, and coordinate invariants
ALTER TABLE "tours"
  ADD CONSTRAINT "tours_owner_check" CHECK (
    ("owner_type" = 'USER' AND "owner_user_id" IS NOT NULL AND "organization_id" IS NULL)
    OR ("owner_type" = 'ORGANIZATION' AND "organization_id" IS NOT NULL)
  ),
  ADD CONSTRAINT "tours_capacity_check" CHECK ("default_capacity" > 0 AND "min_participants" > 0 AND "min_participants" <= "default_capacity"),
  ADD CONSTRAINT "tours_price_check" CHECK ("price_minor_units" >= 0),
  ADD CONSTRAINT "tours_meeting_coords_check" CHECK (
    "meeting_latitude" BETWEEN -90 AND 90 AND "meeting_longitude" BETWEEN -180 AND 180
  );

ALTER TABLE "tour_stops"
  ADD CONSTRAINT "tour_stops_coords_check" CHECK (
    "latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180
  );

ALTER TABLE "tour_schedules"
  ADD CONSTRAINT "tour_schedules_capacity_check" CHECK ("capacity" > 0 AND "ends_at" > "starts_at");

ALTER TABLE "tour_groups"
  ADD CONSTRAINT "tour_groups_capacity_check" CHECK (
    "capacity" > 0
    AND "reserved_seats" >= 0
    AND "confirmed_seats" >= 0
    AND "reserved_seats" + "confirmed_seats" <= "capacity"
    AND "ends_at" > "starts_at"
  );

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_participant_count_check" CHECK ("participant_count" > 0),
  ADD CONSTRAINT "bookings_amount_check" CHECK ("amount_minor_units" >= 0);

CREATE UNIQUE INDEX "tour_group_leaders_one_primary"
  ON "tour_group_leaders" ("tour_group_id")
  WHERE "role" = 'PRIMARY';

CREATE INDEX "tours_meeting_point_gix" ON "tours" USING GIST ("meeting_point");
CREATE INDEX "tour_stops_location_gix" ON "tour_stops" USING GIST ("location");

INSERT INTO "tour_categories" ("id", "slug", "name", "description", "status", "sort_order", "created_at", "updated_at")
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'hiking', 'Hiking', 'Walking and trekking tours', 'ACTIVE', 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'cultural', 'Cultural', 'Heritage, city, and cultural tours', 'ACTIVE', 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', 'adventure', 'Adventure', 'Outdoor adventure tours', 'ACTIVE', 30, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

