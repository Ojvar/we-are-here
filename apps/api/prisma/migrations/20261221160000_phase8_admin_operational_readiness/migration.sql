-- AlterEnum
ALTER TYPE "TourStatus" ADD VALUE 'SUSPENDED';

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'USER_SUSPENDED';
ALTER TYPE "AuditAction" ADD VALUE 'USER_REACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZATION_VERIFIED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZATION_SUSPENDED';
ALTER TYPE "AuditAction" ADD VALUE 'ORGANIZATION_REACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_FORCE_ARCHIVED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_SUSPENDED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_REACTIVATED';
ALTER TYPE "AuditAction" ADD VALUE 'SUPPORT_NOTE_CREATED';

-- CreateEnum
CREATE TYPE "SupportNoteTargetType" AS ENUM ('USER', 'ORGANIZATION', 'BOOKING', 'COMPLAINT', 'TOUR');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN "verified_at" TIMESTAMPTZ(3),
ADD COLUMN "verified_by_user_id" UUID;

-- CreateTable
CREATE TABLE "support_notes" (
    "id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "target_type" "SupportNoteTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "organizations_verified_at_idx" ON "organizations"("verified_at");

-- CreateIndex
CREATE INDEX "support_notes_target_type_target_id_created_at_idx" ON "support_notes"("target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "support_notes_organization_id_created_at_idx" ON "support_notes"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "support_notes_author_user_id_created_at_idx" ON "support_notes"("author_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_notes" ADD CONSTRAINT "support_notes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
