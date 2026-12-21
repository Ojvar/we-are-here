-- CreateEnum
CREATE TYPE "ChatConversationType" AS ENUM ('GROUP', 'DIRECT');

-- CreateEnum
CREATE TYPE "ChatMessageKind" AS ENUM ('TEXT', 'PRESET');

-- CreateEnum
CREATE TYPE "ChatPresetCode" AS ENUM ('ARRIVING_SOON', 'STOPPING_NOW', 'NEED_ASSISTANCE', 'ALL_CLEAR');

-- CreateEnum
CREATE TYPE "ChatReceiptStatus" AS ENUM ('DELIVERED', 'READ');

-- CreateEnum
CREATE TYPE "CallSessionKind" AS ENUM ('VOICE', 'VIDEO', 'PTT');

-- CreateEnum
CREATE TYPE "CallSessionStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "PttFloorAction" AS ENUM ('ACQUIRED', 'RELEASED', 'FORCE_RELEASED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "DriverModeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "CallQualityEventType" AS ENUM ('QUALITY_DEGRADED', 'RECONNECTING', 'ICE_FAILED', 'DISCONNECTED');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'CHAT_CONVERSATION_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'CHAT_MESSAGE_SENT';
ALTER TYPE "AuditAction" ADD VALUE 'CALL_SESSION_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'CALL_SESSION_ENDED';
ALTER TYPE "AuditAction" ADD VALUE 'CALL_TOKEN_ISSUED';
ALTER TYPE "AuditAction" ADD VALUE 'PTT_FLOOR_ACQUIRED';
ALTER TYPE "AuditAction" ADD VALUE 'PTT_FLOOR_RELEASED';
ALTER TYPE "AuditAction" ADD VALUE 'PTT_FLOOR_FORCE_RELEASED';
ALTER TYPE "AuditAction" ADD VALUE 'DRIVER_MODE_ENABLED';
ALTER TYPE "AuditAction" ADD VALUE 'DRIVER_MODE_DISABLED';
ALTER TYPE "AuditAction" ADD VALUE 'CALL_QUALITY_REPORTED';

-- CreateTable
CREATE TABLE "chat_conversations" (
    "id" UUID NOT NULL,
    "type" "ChatConversationType" NOT NULL,
    "tour_group_id" UUID,
    "organization_id" UUID,
    "direct_pair_key" TEXT,
    "group_conversation_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chat_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_participants" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_read_at" TIMESTAMPTZ(3),

    CONSTRAINT "chat_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "client_message_id" TEXT NOT NULL,
    "kind" "ChatMessageKind" NOT NULL DEFAULT 'TEXT',
    "body" TEXT,
    "preset_code" "ChatPresetCode",
    "attachment_url" TEXT,
    "attachment_mime_type" TEXT,
    "attachment_size_bytes" INTEGER,
    "attachment_checksum" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_message_receipts" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "ChatReceiptStatus" NOT NULL,
    "delivered_at" TIMESTAMPTZ(3),
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chat_message_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_sessions" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "created_by_user_id" UUID NOT NULL,
    "kind" "CallSessionKind" NOT NULL,
    "status" "CallSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "room_name" TEXT NOT NULL,
    "floor_holder_user_id" UUID,
    "floor_acquired_at" TIMESTAMPTZ(3),
    "floor_expires_at" TIMESTAMPTZ(3),
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "call_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_participants" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "left_at" TIMESTAMPTZ(3),

    CONSTRAINT "call_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ptt_floor_events" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "action" "PttFloorAction" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ptt_floor_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_mode_sessions" (
    "id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "DriverModeStatus" NOT NULL DEFAULT 'INACTIVE',
    "enabled_at" TIMESTAMPTZ(3),
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "driver_mode_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_quality_events" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "tour_group_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "CallQualityEventType" NOT NULL,
    "packet_loss_pct" DECIMAL(5,2),
    "rtt_ms" INTEGER,
    "jitter_ms" INTEGER,
    "fallback_hint" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "call_quality_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chat_conversations_direct_pair_key_key" ON "chat_conversations"("direct_pair_key");

-- CreateIndex
CREATE UNIQUE INDEX "chat_conversations_group_conversation_key_key" ON "chat_conversations"("group_conversation_key");

-- CreateIndex
CREATE INDEX "chat_conversations_tour_group_id_type_idx" ON "chat_conversations"("tour_group_id", "type");

-- CreateIndex
CREATE INDEX "chat_conversations_type_updated_at_idx" ON "chat_conversations"("type", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "chat_participants_conversation_id_user_id_key" ON "chat_participants"("conversation_id", "user_id");

-- CreateIndex
CREATE INDEX "chat_participants_user_id_idx" ON "chat_participants"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_conversation_id_sender_id_client_message_id_key" ON "chat_messages"("conversation_id", "sender_id", "client_message_id");

-- CreateIndex
CREATE INDEX "chat_messages_conversation_id_created_at_id_idx" ON "chat_messages"("conversation_id", "created_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "chat_message_receipts_message_id_user_id_key" ON "chat_message_receipts"("message_id", "user_id");

-- CreateIndex
CREATE INDEX "chat_message_receipts_conversation_id_user_id_updated_at_idx" ON "chat_message_receipts"("conversation_id", "user_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "call_sessions_room_name_key" ON "call_sessions"("room_name");

-- CreateIndex
CREATE INDEX "call_sessions_tour_group_id_status_started_at_idx" ON "call_sessions"("tour_group_id", "status", "started_at");

-- CreateIndex
CREATE UNIQUE INDEX "call_participants_session_id_user_id_key" ON "call_participants"("session_id", "user_id");

-- CreateIndex
CREATE INDEX "call_participants_user_id_joined_at_idx" ON "call_participants"("user_id", "joined_at");

-- CreateIndex
CREATE INDEX "ptt_floor_events_session_id_created_at_idx" ON "ptt_floor_events"("session_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "driver_mode_sessions_tour_group_id_user_id_key" ON "driver_mode_sessions"("tour_group_id", "user_id");

-- CreateIndex
CREATE INDEX "driver_mode_sessions_tour_group_id_status_idx" ON "driver_mode_sessions"("tour_group_id", "status");

-- CreateIndex
CREATE INDEX "call_quality_events_session_id_created_at_idx" ON "call_quality_events"("session_id", "created_at");

-- CreateIndex
CREATE INDEX "call_quality_events_tour_group_id_created_at_idx" ON "call_quality_events"("tour_group_id", "created_at");

-- AddForeignKey
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_conversations" ADD CONSTRAINT "chat_conversations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_participants" ADD CONSTRAINT "chat_participants_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_participants" ADD CONSTRAINT "chat_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message_receipts" ADD CONSTRAINT "chat_message_receipts_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "chat_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message_receipts" ADD CONSTRAINT "chat_message_receipts_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "chat_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_message_receipts" ADD CONSTRAINT "chat_message_receipts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_sessions" ADD CONSTRAINT "call_sessions_floor_holder_user_id_fkey" FOREIGN KEY ("floor_holder_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_participants" ADD CONSTRAINT "call_participants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ptt_floor_events" ADD CONSTRAINT "ptt_floor_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ptt_floor_events" ADD CONSTRAINT "ptt_floor_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ptt_floor_events" ADD CONSTRAINT "ptt_floor_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_mode_sessions" ADD CONSTRAINT "driver_mode_sessions_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_mode_sessions" ADD CONSTRAINT "driver_mode_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_quality_events" ADD CONSTRAINT "call_quality_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "call_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_quality_events" ADD CONSTRAINT "call_quality_events_tour_group_id_fkey" FOREIGN KEY ("tour_group_id") REFERENCES "tour_groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_quality_events" ADD CONSTRAINT "call_quality_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
