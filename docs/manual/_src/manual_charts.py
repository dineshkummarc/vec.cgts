# -*- coding: utf-8 -*-
"""ผังงานเฉพาะของคู่มือระบบ (MC-01 … MC-03) — สัญลักษณ์ ISO 5807 ด้วย flowkit ของ docs/workflow
   ตรวจสอบตรรกะจากโค้ด ณ 4 ธ.ค. 2569: api/auth.php, api/_security.php, admin-officer.jsx (ImportDocument), api/cases.php"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', '..', 'workflow', '_src'))

from flowkit import Chart  # noqa: E402

lx = Chart.lx


def mc01():
    """การเข้าสู่ระบบ + ยืนยันตัวตน 2 ขั้นตอน"""
    c = Chart('MC-01', ['ผู้ใช้', 'ระบบ CGTS'], 11)
    c.n('s', 'term', 0, 0, 'เริ่มต้น\nเปิดหน้าเข้าสู่ระบบ')
    c.n('in', 'io', 0, 1, 'กรอกชื่อผู้ใช้\nและรหัสผ่าน', step=1)
    c.n('d1', 'dec', 1, 2, 'รหัสผ่านถูกต้อง\nและไม่ถูกจำกัด?', w=320)
    c.n('d2', 'dec', 1, 3, 'เปิดใช้\n2FA?')
    c.n('otp', 'io', 0, 4, 'กรอกรหัส 6 หลักจากแอป\nAuthenticator หรือรหัสสำรอง', step=2)
    c.n('d3', 'dec', 1, 5, 'รหัสถูกต้อง?', w=300)
    c.n('ses', 'proc', 1, 6, 'บันทึกอุปกรณ์ที่เข้าใช้\nถ้าเกินจำนวนที่กำหนด ระบบ\nออกจากระบบอุปกรณ์เก่าสุด', step=3)
    c.n('d4', 'dec', 1, 7, 'ต้องเปลี่ยน\nรหัสผ่าน?')
    c.n('chg', 'proc', 0, 8, 'ตั้งรหัสผ่านใหม่\nก่อนใช้งาน', step=4)
    c.n('home', 'proc', 1, 9, 'เปิดหน้าหลักและเมนู\nตามบทบาทของผู้ใช้', step=5)
    c.n('end', 'term', 1, 10, 'สิ้นสุด\n(เข้าใช้งานได้)')

    c.e('s', 'in')
    c.e('in', 'd1', ex='b', en='l', via=[(None, None)])
    c.e('d1', 'in', ex='t', en='r', via=[(None, 340)], label='ไม่ผ่าน')
    c.e('d1', 'd2', label='ผ่าน')
    c.e('d2', 'otp', ex='l', en='t', label='เปิด')
    c.e('d2', 'd3', label='ไม่เปิด')
    c.e('otp', 'd3', ex='b', en='l', via=[(None, None)])
    c.e('d3', 'otp', ex='r', en='r', gx=lx(1, 0.965), label='ไม่ถูกต้อง\n(เกิน 5 ครั้ง\nเริ่มใหม่)', lpos=(-120, -150))
    c.e('d3', 'ses', label='ถูกต้อง')
    c.e('ses', 'd4')
    c.e('d4', 'chg', ex='l', en='t', label='ใช่')
    c.e('chg', 'home', ex='b', en='l', via=[(None, None)])
    c.e('d4', 'home', label='ไม่ใช่')
    c.e('home', 'end')
    return c


def mc02():
    """นำเข้าsubjectจากเอกสาร (หัวหน้าธุรการ) — 3 ขั้น พร้อมกลุ่มงานและ SLA เฉพาะsubject"""
    c = Chart('MC-02', ['หัวหน้าธุรการ', 'ระบบ CGTS / ผู้ช่วย AI'], 11)
    c.n('s', 'term', 0, 0, 'เริ่มต้น\nได้รับหนังสือ / เอกสาร')
    c.n('att', 'manual', 0, 1, 'ขั้นที่ 1: แนบไฟล์หนังสือ\nเลขหนังสือเดิม\nหน่วยงานที่ส่งsubject', step=1)
    c.n('d0', 'dec', 0, 2, 'ใช้ AI\nช่วยกรอก?')
    c.n('ai', 'proc', 1, 2, 'ผู้ช่วย AI อ่านไฟล์ / ข้อความ\nเสนอค่าในแบบฟอร์ม\nให้ตรวจก่อนใช้', step=2)
    c.n('grp', 'proc', 0, 3, 'เลือกความเร่งด่วน ชั้นความลับ\nและกลุ่มงานที่รับผิดชอบ', step=3)
    c.n('sla', 'proc', 1, 3, 'แสดงแผง SLA (ยุบอยู่):\nใช้ค่า SLA ตามค่าของระบบ\nรวมวันตามสายงานของกลุ่ม', step=4)
    c.n('d1', 'dec', 0, 4, 'ปรับ SLA\nเฉพาะsubject?')
    c.n('edit', 'proc', 0, 5, 'เปิดแผง SLA แล้วแก้จำนวนวัน\n(หัวหน้าธุรการ: ไม่เกินค่าระบบ)', step=5)
    c.n('det', 'manual', 0, 6, 'ขั้นที่ 2: หัวข้อsubject\nหน่วยงานที่เกี่ยวข้อง\nรายละเอียด', step=6)
    c.n('per', 'manual', 0, 7, 'ขั้นที่ 3: ผู้ร้อง / ต้นsubject\nที่อยู่ ช่องทางติดto  (ถ้ามี)', step=7)
    c.n('d2', 'dec', 0, 8, 'บันทึก\nแบบใด?')
    c.n('circ', 'proc', 1, 7, 'เวียนหนังสือ: แจ้งผู้ใช้ทุกคน\nเก็บในเมนู "หนังสือเวียน"\n(ไม่ออกเลขสำนวน)', step=9)
    c.n('end', 'term', 1, 6, 'สิ้นสุด\n(เวียนหนังสือแล้ว)')
    c.n('reg', 'proc', 1, 9, 'ตรวจหน้าสรุปแล้วยืนยัน: ออก\nเลขทะเบียน บันทึก SLA เฉพาะ\nsubject เริ่มนับ SLA รับsubject', step=8)
    c.n('H', 'conn', 1, 10, 'H', note='เข้าสู่ FC-01 ขั้นที่ 5')

    c.e('s', 'att')
    c.e('att', 'd0')
    c.e('d0', 'ai', ex='r', en='l', label='ใช่')
    c.e('ai', 'grp', ex='b', en='t')
    c.e('d0', 'grp', label='ไม่ใช่')
    c.e('grp', 'sla', ex='r', en='l')
    c.e('grp', 'd1')
    c.e('d1', 'edit', label='ใช่')
    c.e('d1', 'det', ex='l', en='l', gx=lx(0, 0.035), label='ไม่ใช่', lpos=(-6, -60))
    c.e('edit', 'det')
    c.e('det', 'per')
    c.e('per', 'd2')
    c.e('d2', 'circ', ex='r', en='b', label='เวียนหนังสือ')
    c.e('circ', 'end', ex='t', en='b')
    c.e('d2', 'reg', ex='b', en='l', via=[(None, None)], label='ลงทะเบียน', lpos=(10, 8))
    c.e('reg', 'H')
    return c


def mc03():
    """ภาพรวมวงจรของsubjectในระบบ"""
    c = Chart('MC-03', ['ผู้ร้อง / หัวหน้าธุรการ', 'ผอ.สำนัก', 'ผอ.กลุ่ม', 'นิติกร / เจ้าหน้าที่ธุรการ'], 9)
    c.n('s', 'term', 0, 0, 'เริ่มต้น\nมีsubjectเข้า')
    c.n('in', 'io', 0, 1, 'ยื่นทางเว็บไซต์ หรือ\nนำเข้าsubjectจากเอกสาร', step=1)
    c.n('pr', 'proc', 0, 2, 'กลั่นกรอง และเกษียน\nเสนอ ผอ.สำนัก', step=2)
    c.n('as', 'proc', 1, 3, 'มอบหมายสั่งการ\nกลุ่มงานหลัก / กลุ่มร่วม', step=3)
    c.n('gp', 'proc', 2, 4, 'มอบหมายนิติกร\n(สายนิติการ / วินัย)', step=4)
    c.n('wk', 'proc', 3, 5, 'ดำเนินการ / ตรวจข้อเท็จจริง\nจัดทำและส่งรายงาน', step=5)
    c.n('rv', 'proc', 2, 6, 'พิจารณารายงาน\nเสนอ ผอ.สำนัก', step=6)
    c.n('d', 'dec', 1, 7, 'ข้อสั่งการ?')
    c.n('cl', 'proc', 0, 8, 'Close subject / ส่งหน่วยงานภายนอก\nเก็บsubject หรือเClose subjectใหม่', step=7)

    c.e('s', 'in')
    c.e('in', 'pr')
    c.e('pr', 'as', ex='r', en='t')
    c.e('as', 'gp', ex='r', en='t', label='วินัย / นิติการ', lpos=(4, -36))
    c.e('as', 'wk', ex='b', en='t', label='บริหารทั่วไป')
    c.e('gp', 'wk', ex='r', en='t')
    c.e('wk', 'rv', ex='l', en='r')
    c.e('rv', 'd', ex='b', en='t')
    c.e('d', 'wk', ex='r', en='b', label='ส่งกลับแก้ไข', lpos=(40, 4))
    c.e('d', 'cl', ex='l', en='t', label='อนุมัติ / Close subject')
    return c


ALL = [mc01, mc02, mc03]

if __name__ == '__main__':
    out = os.path.join(HERE, '..', 'img')
    os.makedirs(out, exist_ok=True)
    for f in ALL:
        ch = f()
        print(ch.code, ch.render(os.path.join(out, ch.code + '.png'), scale=1.0))
