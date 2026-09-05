-- AlterTable
ALTER TABLE "users" ADD COLUMN     "displayId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_displayId_key" ON "users"("displayId");
