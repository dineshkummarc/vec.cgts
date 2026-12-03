-- ลบรายการอ้างอิงที่ซ้ำ (หมวด + หมวดย่อย + ชื่อ เดียวกัน) เก็บรายการแรกไว้
-- สาเหตุ: การนำเข้า ZIP เดิมใช้ ON DUPLICATE KEY แต่ตารางไม่มี unique key จึงเพิ่มซ้ำทุกครั้ง
-- รันซ้ำได้
SET NAMES utf8mb4;

DELETE t1 FROM lookup_items t1
  JOIN lookup_items t2
    ON t2.category = t1.category
   AND t2.name = t1.name
   AND COALESCE(t2.sub_category, '') = COALESCE(t1.sub_category, '')
   AND t2.id < t1.id;
