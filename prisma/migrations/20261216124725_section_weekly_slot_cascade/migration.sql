-- DropForeignKey
ALTER TABLE "section_weekly_slot" DROP CONSTRAINT "section_weekly_slot_slotId_fkey";

-- AddForeignKey
ALTER TABLE "section_weekly_slot" ADD CONSTRAINT "section_weekly_slot_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "academic_time_slot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
