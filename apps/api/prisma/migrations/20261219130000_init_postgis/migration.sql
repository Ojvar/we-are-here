-- Enable PostGIS for later spatial queries (tour routes, live location, geofences).
CREATE EXTENSION IF NOT EXISTS postgis;

-- CreateTable
CREATE TABLE "schema_bootstrap" (
    "id" TEXT NOT NULL,
    "applied_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schema_bootstrap_pkey" PRIMARY KEY ("id")
);

INSERT INTO "schema_bootstrap" ("id") VALUES ('phase-1-foundation');
