-- CreateEnum
CREATE TYPE "MediaAssetVisibility" AS ENUM ('PRIVATE', 'GROUP', 'PUBLIC');

-- CreateEnum
CREATE TYPE "MediaAssetStatus" AS ENUM ('PENDING_UPLOAD', 'READY', 'REJECTED', 'DELETED');

-- CreateEnum
CREATE TYPE "MediaAssetScope" AS ENUM ('USER', 'GROUP', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "MemoryVisibility" AS ENUM ('PRIVATE', 'GROUP', 'PUBLIC_APPROVED');

-- CreateEnum
CREATE TYPE "MemoryModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "TourReviewStatus" AS ENUM ('VISIBLE', 'HIDDEN');

-- CreateEnum
CREATE TYPE "ComplaintTargetType" AS ENUM ('TOUR', 'TOUR_GROUP', 'LEADER', 'ORGANIZATION', 'MEMORY', 'COMMENT', 'REVIEW');

-- CreateEnum
CREATE TYPE "ComplaintCategory" AS ENUM ('SAFETY', 'HARASSMENT', 'FRAUD', 'CONTENT', 'PRIVACY', 'OTHER');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "ModerationActionType" AS ENUM ('APPROVE', 'REJECT', 'HIDE', 'REMOVE', 'WARN', 'RESOLVE_COMPLAINT', 'DISMISS_COMPLAINT');

-- CreateEnum
CREATE TYPE "ModerationTargetType" AS ENUM ('MEMORY', 'COMMENT', 'REVIEW', 'COMPLAINT', 'MEDIA', 'TOUR', 'TOUR_GROUP', 'USER', 'ORGANIZATION');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'MEDIA_UPLOAD_INITIATED';
ALTER TYPE "AuditAction" ADD VALUE 'MEDIA_UPLOAD_COMPLETED';
ALTER TYPE "AuditAction" ADD VALUE 'MEDIA_DOWNLOAD_AUTHORIZED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_PUBLIC_CONSENT_GRANTED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_PUBLIC_CONSENT_REVOKED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_APPROVED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_HIDDEN';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_COMMENT_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_LIKED';
ALTER TYPE "AuditAction" ADD VALUE 'MEMORY_UNLIKED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_REVIEW_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'TOUR_REVIEW_HIDDEN';
ALTER TYPE "AuditAction" ADD VALUE 'COMPLAINT_FILED';
ALTER TYPE "AuditAction" ADD VALUE 'COMPLAINT_STATUS_CHANGED';
ALTER TYPE "AuditAction" ADD VALUE 'MODERATION_ACTION_RECORDED';

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "tour_group_id" UUID,
    "organization_id" UUID,
    "scope" "MediaAssetScope" NOT NULL DEFAULT 'USER',
    "storage_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "checksum_sha256" TEXT NOT NULL,
    "visibility" "MediaAssetVisibility" NOT NULL DEFAULT 'PRIVATE',
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'PENDING_UPLOAD',
    "uploaded_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_albums" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memory_albums_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memories" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "owner_user_id" UUID NOT NULL,
    "media_asset_id" UUID NOT NULL,
    "caption" TEXT,
    "visibility" "MemoryVisibility" NOT NULL DEFAULT 'GROUP',
    "owner_public_consent" BOOLEAN NOT NULL DEFAULT false,
    "owner_public_consent_at" TIMESTAMPTZ(3),
    "moderation_status" "MemoryModerationStatus" NOT NULL DEFAULT 'PENDING',
    "moderated_by_user_id" UUID,
    "moderated_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_comments" (
    "id" UUID NOT NULL,
    "memory_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "memory_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "memory_likes" (
    "id" UUID NOT NULL,
    "memory_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "memory_likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tour_reviews" (
    "id" UUID NOT NULL,
    "tour_id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "reviewer_user_id" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "status" "TourReviewStatus" NOT NULL DEFAULT 'VISIBLE',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tour_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "complaints" (
    "id" UUID NOT NULL,
    "complainant_user_id" UUID NOT NULL,
    "target_type" "ComplaintTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "tour_id" UUID,
    "tour_group_id" UUID,
    "leader_user_id" UUID,
    "organization_id" UUID,
    "memory_id" UUID,
    "comment_id" UUID,
    "review_id" UUID,
    "category" "ComplaintCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "evidence_media_ids" TEXT[],
    "status" "ComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "resolution_note" TEXT,
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "complaints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "moderation_actions" (
    "id" UUID NOT NULL,
    "moderator_user_id" UUID NOT NULL,
    "target_type" "ModerationTargetType" NOT NULL,
    "target_id" UUID NOT NULL,
    "action" "ModerationActionType" NOT NULL,
    "reason" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "moderation_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_storage_key_key" ON "media_assets"("storage_key");

-- CreateIndex
CREATE INDEX "media_assets_owner_user_id_created_at_idx" ON "media_assets"("owner_user_id", "created_at");

-- CreateIndex
CREATE INDEX "media_assets_tour_group_id_status_idx" ON "media_assets"("tour_group_id", "status");

-- CreateIndex
CREATE INDEX "media_assets_status_visibility_idx" ON "media_assets"("status", "visibility");

-- CreateIndex
CREATE UNIQUE INDEX "memory_albums_tour_group_id_key" ON "memory_albums"("tour_group_id");

-- CreateIndex
CREATE INDEX "memories_tour_group_id_moderation_status_created_at_idx" ON "memories"("tour_group_id", "moderation_status", "created_at");

-- CreateIndex
CREATE INDEX "memories_owner_user_id_created_at_idx" ON "memories"("owner_user_id", "created_at");

-- CreateIndex
CREATE INDEX "memories_visibility_moderation_status_owner_public_consent_idx" ON "memories"("visibility", "moderation_status", "owner_public_consent");

-- CreateIndex
CREATE INDEX "memory_comments_memory_id_created_at_idx" ON "memory_comments"("memory_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "memory_likes_memory_id_user_id_key" ON "memory_likes"("memory_id", "user_id");

-- CreateIndex
CREATE INDEX "memory_likes_user_id_created_at_idx" ON "memory_likes"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "tour_reviews_booking_id_key" ON "tour_reviews"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "tour_reviews_tour_group_id_reviewer_user_id_key" ON "tour_reviews"("tour_group_id", "reviewer_user_id");

-- CreateIndex
CREATE INDEX "tour_reviews_tour_id_status_created_at_idx" ON "tour_reviews"("tour_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "complaints_complainant_user_id_created_at_idx" ON "complaints"("complainant_user_id", "created_at");

-- CreateIndex
CREATE INDEX "complaints_status_created_at_idx" ON "complaints"("status", "created_at");

-- CreateIndex
CREATE INDEX "complaints_target_type_target_id_idx" ON "complaints"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "moderation_actions_target_type_target_id_created_at_idx" ON "moderation_actions"("target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "moderation_actions_moderator_user_id_created_at_idx" ON "moderation_actions"("moderator_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_albums" ADD CONSTRAINT "memory_albums_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "memory_albums"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_media_asset_id_fkey" FOREIGN KEY ("media_asset_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_comments" ADD CONSTRAINT "memory_comments_memory_id_fkey" FOREIGN KEY ("memory_id") REFERENCES "memories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_comments" ADD CONSTRAINT "memory_comments_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_likes" ADD CONSTRAINT "memory_likes_memory_id_fkey" FOREIGN KEY ("memory_id") REFERENCES "memories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memory_likes" ADD CONSTRAINT "memory_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_reviews" ADD CONSTRAINT "tour_reviews_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_reviews" ADD CONSTRAINT "tour_reviews_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_reviews" ADD CONSTRAINT "tour_reviews_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tour_reviews" ADD CONSTRAINT "tour_reviews_reviewer_user_id_fkey" FOREIGN KEY ("reviewer_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_complainant_user_id_fkey" FOREIGN KEY ("complainant_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_tour_id_fkey" FOREIGN KEY ("tour_id") REFERENCES "tours"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_leader_user_id_fkey" FOREIGN KEY ("leader_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_memory_id_fkey" FOREIGN KEY ("memory_id") REFERENCES "memories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "memory_comments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "complaints" ADD CONSTRAINT "complaints_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "tour_reviews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "moderation_actions" ADD CONSTRAINT "moderation_actions_moderator_user_id_fkey" FOREIGN KEY ("moderator_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
