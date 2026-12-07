# -*- coding: utf-8 -*-
"""สร้างเอกสาร Word: ผังงานการดำเนินsubject/สำนวน (สัญลักษณ์ ISO 5807, รูปแบบเอกสารควบคุม ISO 9001)
   python build_docx.py  → ../ผังงานการดำเนินsubjectและสำนวน (ISO 5807).docx"""
import os
from PIL import Image
from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, Cm, RGBColor

import charts
import flowkit

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = os.path.join(HERE, '..', 'img')
OUT = os.path.join(HERE, '..', 'ผังงานการดำเนินsubjectและสำนวน (ISO 5807).docx')
FONT = 'TH Sarabun New'
MAROON = RGBColor(0x6E, 0x1C, 0x28)
DOC_NO = 'CGTS-WI-01'
REV = '00'
EFF = '3 ธันวาคม 2569'

# ───────────────────────── helpers ─────────────────────────

def set_font(run, size=16, bold=None, color=None, italic=None):
    run.font.name = FONT
    rpr = run._element.get_or_add_rPr()
    rf = rpr.find(qn('w:rFonts'))
    if rf is None:
        rf = OxmlElement('w:rFonts'); rpr.insert(0, rf)
    for a in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        rf.set(qn(a), FONT)
    run.font.size = Pt(size)
    szcs = rpr.find(qn('w:szCs'))
    if szcs is None:
        szcs = OxmlElement('w:szCs'); rpr.append(szcs)
    szcs.set(qn('w:val'), str(int(size * 2)))
    if bold is not None:
        run.font.bold = bold
        b = rpr.find(qn('w:bCs'))
        if bold and b is None:
            rpr.append(OxmlElement('w:bCs'))
    if italic is not None:
        run.font.italic = italic
    if color is not None:
        run.font.color.rgb = color


def style_font(style, size, bold=False, color=None):
    style.font.name = FONT
    style.font.size = Pt(size)
    style.font.bold = bold
    if color is not None:
        style.font.color.rgb = color
    rpr = style.element.get_or_add_rPr()
    rf = rpr.find(qn('w:rFonts'))
    if rf is None:
        rf = OxmlElement('w:rFonts'); rpr.insert(0, rf)
    for a in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        rf.set(qn(a), FONT)
    for k in ('w:asciiTheme', 'w:hAnsiTheme', 'w:cstheme', 'w:eastAsiaTheme'):
        if rf.get(qn(k)) is not None:
            del rf.attrib[qn(k)]
    szcs = rpr.find(qn('w:szCs'))
    if szcs is None:
        szcs = OxmlElement('w:szCs'); rpr.append(szcs)
    szcs.set(qn('w:val'), str(int(size * 2)))
    if bold and rpr.find(qn('w:bCs')) is None:
        rpr.append(OxmlElement('w:bCs'))


def para(doc_or_cell, text='', size=16, bold=False, align=None, before=0, after=4, color=None, keep=False,
         indent=None, style=None):
    p = doc_or_cell.add_paragraph(style=style) if style else doc_or_cell.add_paragraph()
    pf = p.paragraph_format
    pf.space_before, pf.space_after = Pt(before), Pt(after)
    pf.line_spacing = 1.0
    if keep: pf.keep_with_next = True
    if indent is not None: pf.left_indent = Cm(indent)
    if align: p.alignment = align
    if text:
        add_runs(p, text, size, bold, color)
    return p


def add_runs(p, text, size=16, bold=False, color=None):
    """รองรับ **ตัวหนา** แบบง่าย"""
    parts = text.split('**')
    for i, part in enumerate(parts):
        if not part: continue
        r = p.add_run(part)
        set_font(r, size, bold or (i % 2 == 1), color)
    return p


def shade(cell, hex_fill):
    tcPr = cell._element.get_or_add_tcPr()
    sh = OxmlElement('w:shd')
    sh.set(qn('w:val'), 'clear'); sh.set(qn('w:color'), 'auto'); sh.set(qn('w:fill'), hex_fill)
    tcPr.append(sh)


def cell_margins(table, top=40, bottom=40, left=90, right=90):
    tblPr = table._element.tblPr
    mar = OxmlElement('w:tblCellMar')
    for k, v in (('top', top), ('left', left), ('bottom', bottom), ('right', right)):
        e = OxmlElement(f'w:{k}'); e.set(qn('w:w'), str(v)); e.set(qn('w:type'), 'dxa'); mar.append(e)
    tblPr.append(mar)


def repeat_header(row):
    trPr = row._tr.get_or_add_trPr()
    h = OxmlElement('w:tblHeader'); h.set(qn('w:val'), 'true'); trPr.append(h)


def no_split(row):
    trPr = row._tr.get_or_add_trPr()
    c = OxmlElement('w:cantSplit'); c.set(qn('w:val'), 'true'); trPr.append(c)


def set_col_widths(table, widths_cm):
    table.autofit = False
    tblPr = table._element.tblPr
    lay = OxmlElement('w:tblLayout'); lay.set(qn('w:type'), 'fixed'); tblPr.append(lay)
    grid = table._element.tblGrid
    for gc, w in zip(grid.findall(qn('w:gridCol')), widths_cm):
        gc.set(qn('w:w'), str(int(w * 567)))
    for row in table.rows:
        for c, w in zip(row.cells, widths_cm):
            c.width = Cm(w)


def table(doc, headers, rows, widths, size=14, head_fill='6E1C28', center_cols=()):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = 'Table Grid'
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell_margins(t)
    hdr = t.rows[0]
    repeat_header(hdr)
    for i, h in enumerate(headers):
        c = hdr.cells[i]
        c.text = ''
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        add_runs(p, h, size, True, RGBColor(255, 255, 255))
        shade(c, head_fill)
        p.paragraph_format.keep_with_next = True
        c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    for ri, r in enumerate(rows):
        row = t.add_row()
        no_split(row)
        for i, val in enumerate(r):
            c = row.cells[i]
            c.text = ''
            lines = val.split('\n') if isinstance(val, str) else [str(val)]
            for li, ln in enumerate(lines):
                p = c.paragraphs[0] if li == 0 else c.add_paragraph()
                p.paragraph_format.space_after = Pt(0)
                p.paragraph_format.line_spacing = 1.0
                if i in center_cols: p.alignment = WD_ALIGN_PARAGRAPH.CENTER
                add_runs(p, ln, size)
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER if i in center_cols else WD_CELL_VERTICAL_ALIGNMENT.TOP
            if ri % 2 == 1: shade(c, 'F7F4F2')
    set_col_widths(t, widths)
    para(doc, '', after=2)
    return t


def field(run, instr):
    for kind, text in (('begin', None), ('instr', instr), ('separate', None), ('text', '1'), ('end', None)):
        if kind == 'instr':
            it = OxmlElement('w:instrText'); it.set(qn('xml:space'), 'preserve'); it.text = f' {text} '
            run._r.append(it)
        elif kind == 'text':
            t = OxmlElement('w:t'); t.text = text; run._r.append(t)
        else:
            fc = OxmlElement('w:fldChar'); fc.set(qn('w:fldCharType'), kind); run._r.append(fc)


def heading(doc, text, level, new_page=False):
    p = doc.add_heading('', level=level)
    p.paragraph_format.page_break_before = new_page
    add_runs(p, text, 20 if level == 1 else 17, True, MAROON if level == 1 else RGBColor(0x33, 0x33, 0x33))
    p.paragraph_format.keep_with_next = True
    return p


def picture(doc, path, max_w=16.0, max_h=21.5):
    w, h = Image.open(path).size
    wcm = max_w
    if h / w * wcm > max_h:
        wcm = max_h * w / h
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(path, width=Cm(wcm))
    return p


def caption(doc, text):
    p = para(doc, text, 14, True, WD_ALIGN_PARAGRAPH.CENTER, after=8)
    return p


def bullets(doc, items, size=16):
    for it in items:
        p = doc.add_paragraph(style='List Bullet')
        p.paragraph_format.space_after = Pt(1)
        p.paragraph_format.line_spacing = 1.0
        add_runs(p, it, size)

# ───────────────────────── content ─────────────────────────

CHECK = '☐ ผ่าน\n☐ ไม่ผ่าน'

FLOWS = [
    dict(code='FC-01', title='การรับsubject กลั่นกรอง และมอบหมายกลุ่มงาน (ทุกประเภท)',
         intro='ใช้กับsubjectทุกประเภท ตั้งแต่มีsubjectร้องเรียนหรือหนังสือเข้า จนถึงการไม่รับsubject (สิ้นสุด) '
               'หรือการมอบหมายกลุ่มงานหลัก แล้วแยกไปตามประเภทงานของกลุ่ม: วินัย/นิติการ (FC-02) '
               'บริหารงานทั่วไป (FC-04) และsubjectย่อยของกลุ่มร่วมดำเนินการ (FC-03)',
         steps=[
             ('1', 'ผู้ร้องเรียน', 'ยื่นsubjectผ่านแบบฟอร์มบนเว็บไซต์สาธารณะ พร้อมแนบหลักฐาน',
              'ระบบรับข้อมูลและไฟล์แนบครบถ้วน', '–'),
             ('2', 'หัวหน้าธุรการ', 'บันทึกรับsubjectที่มาทางหนังสือหรือช่องทางอื่นเข้าระบบ (รวมถึงการนำเข้าข้อมูล)',
              'subjectปรากฏในทะเบียนรับsubject', '–'),
             ('3', 'ระบบ CGTS', 'ออกเลขทะเบียนsubject (รูปแบบ <คำนำหน้า>-<ปี พ.ศ.>-<ลำดับ 4 หลัก>) และรหัสTrack status '
              '— ข้อมูลทดสอบใช้เลขลงท้าย -TEST แยกจากเลขจริง',
              'สถานะ "รับsubject" และเริ่มนับ SLA ขั้นรับsubject', 'รับsubject 1 วัน'),
             ('4', 'ระบบ CGTS / ผู้ร้องเรียน', 'แสดงใบรับsubjectและรหัสTrack status',
              'ผู้ร้องตรวจสถานะออนไลน์ได้ 3 ระดับ: รับsubject → อยู่ระหว่างการดำเนินการ → ดำเนินการเสร็จสิ้น', '–'),
             ('5', 'หัวหน้าธุรการ', 'ตรวจสอบ/กลั่นกรองความครบถ้วนของsubjectและอำนาจหน้าที่',
              'เห็นเฉพาะsubjectที่ยังไม่ได้มอบหมาย', '–'),
             ('6', 'หัวหน้าธุรการ', 'กรณีไม่รับsubjectไว้พิจารณา บันทึกผลและเหตุผล',
              'สถานะ "ไม่รับsubject" — subjectสิ้นสุด ไม่นับเป็นsubjectค้าง', '–'),
             ('7', 'หัวหน้าธุรการ', 'เกษียนเสนอ ผอ.สำนัก พร้อมเสนอกลุ่มงาน/ผู้รับผิดชอบ (ข้อเสนอการมอบหมาย)',
              'สถานะ "กลั่นกรอง"; ผอ.สำนักได้รับแจ้งเตือน; ข้อเสนอเดิมที่ค้างอยู่ถูกแทนที่', 'เสนอ ผอ.สำนัก 2 วัน'),
             ('8', 'ผอ.สำนัก', 'พิจารณาข้อเสนอ — เห็นชอบตามที่เสนอ หรือเปลี่ยนกลุ่มงาน/ผู้รับผิดชอบ',
              'ต้องระบุข้อสั่งการอย่างน้อย 3 ตัวอักษร', '–'),
             ('9', 'ผอ.สำนัก', 'มอบหมายกลุ่มงานหลัก (เลือกกลุ่มร่วมดำเนินการได้หลายกลุ่ม) และเลือกส่งตรงถึง ผอ.กลุ่ม '
              'หรือส่งผ่านเจ้าหน้าที่ธุรการกลุ่ม',
              'สถานะ "มอบหมายแล้ว"; แจ้งเตือนผู้รับมอบหมายและหัวหน้าธุรการ', '–'),
             ('10', 'ระบบ CGTS', 'แยกsubjectย่อยเลข <เลขหลัก>-N ให้แต่ละกลุ่มร่วมดำเนินการ',
              'subjectย่อยผูกกับsubjectหลัก; ไทม์ไลน์บันทึก "มอบหมายกลุ่มร่วมดำเนินการ"', '–'),
         ]),
    dict(code='FC-02', title='สำนวนวินัย / นิติการ (สายนิติกร)',
         intro='ใช้กับsubjectที่มอบหมายกลุ่มงานวินัยหรือนิติการ ตั้งแต่กลุ่มรับsubject มอบหมายนิติกร ตรวจข้อเท็จจริง '
               'เสนอรายงานตามสายบังคับบัญชา จนถึง ผอ.สำนักสั่งการ (Close subject → FC-06 หรือส่งหน่วยงานภายนอก → FC-05)',
         steps=[
             ('1', 'เจ้าหน้าที่ธุรการกลุ่ม', 'ออกเลขรับภายในกลุ่ม และเกษียนเสนอ ผอ.กลุ่ม '
              '(ข้ามขั้นนี้เมื่อ ผอ.สำนักสั่งส่งตรงถึง ผอ.กลุ่ม — ระบบออกเลขรับให้อัตโนมัติ)',
              'เลขรับกลุ่มเรียงto เนื่องรายปี (ข้อมูลทดสอบแยกลำดับ)', 'เสนอ ผอ.กลุ่ม 1 วัน'),
             ('2', 'ผอ.กลุ่ม', 'พิจารณาและมอบหมายนิติกรผู้รับผิดชอบ',
              'สถานะ "มอบหมายแล้ว"; นิติกรได้รับแจ้งเตือน', 'มอบหมายนิติกร 1 วัน'),
             ('3', 'นิติกร', 'ตรวจรับsubjectที่ได้รับมอบหมาย', 'subjectปรากฏในรายการของนิติกรผู้รับผิดชอบเท่านั้น', '–'),
             ('4', 'ผอ.กลุ่ม', 'กรณีนิติกรเกษียนกลับ (รับดำเนินการไม่ได้) รับsubjectคืนและมอบหมายนิติกรใหม่',
              'ไทม์ไลน์ "เกษียนกลับ ผอ.กลุ่ม"; เปิดให้มอบหมายใหม่ได้', '–'),
             ('5', 'นิติกร', 'ตรวจข้อเท็จจริง/สอบสวน และบันทึกร่างรายงาน (แก้ไขได้จนกว่าจะส่ง)',
              'สถานะ "จัดทำรายงาน"; เริ่ม SLA ขั้นตรวจข้อเท็จจริง', 'ตรวจข้อเท็จจริง 15 วัน'),
             ('6', 'นิติกร', 'ส่งรายงานผลการดำเนินการถึง ผอ.กลุ่ม',
              'รายงานถูกล็อกไม่ให้แก้ไข; ผอ.กลุ่มได้รับแจ้งเตือน', '–'),
             ('7', 'ผอ.กลุ่ม', 'พิจารณารายงานผล — ไม่เห็นชอบ: ส่งกลับให้นิติกร (คนเดิมหรือคนใหม่) แก้ไข พร้อมไฟล์แนบ',
              'ไทม์ไลน์ "ผอ.กลุ่มส่งกลับให้แก้ไขรายงาน"; ปลดล็อกรายงาน', '–'),
             ('8', 'เจ้าหน้าที่ธุรการกลุ่ม', 'กรณีsubjectมีเจ้าหน้าที่ธุรการเจ้าของsubject: รับรายงานจาก ผอ.กลุ่ม แล้วเกษียนเสนอ ผอ.สำนัก',
              'เสร็จขั้นตรวจข้อเท็จจริง; เริ่ม SLA เสนอผู้บังคับบัญชา', 'เสนอผู้บังคับบัญชา 5 วัน'),
             ('9', 'ผอ.กลุ่ม', 'กรณีไม่มีเจ้าหน้าที่ธุรการเจ้าของsubject หรือเป็นsubjectย่อย: เสนอรายงานตรงถึง ผอ.สำนัก '
              '(ต้องมีความเห็นนอกเหนือคำขึ้นต้น "เรียน …")',
              'เริ่ม SLA เสนอผู้บังคับบัญชา; ผอ.สำนักได้รับแจ้งเตือน', 'เสนอผู้บังคับบัญชา 5 วัน'),
             ('10', 'ผอ.สำนัก', 'พิจารณารายงานผลและสั่งการ: (ก) ส่งนิติกรแก้ไขโดยตรง (ข) ส่งกลับ ผอ.กลุ่มพร้อมข้อสั่งการใหม่ '
              '(ค) สั่งส่งรายงานให้หน่วยงานภายนอก → FC-05 (ง) ออกคำสั่ง/Close subject → FC-06',
              'ข้อสั่งการอย่างน้อย 3 ตัวอักษร; ทุกทางเลือกบันทึกลงไทม์ไลน์', 'ออกคำสั่ง 3 วัน'),
         ]),
    dict(code='FC-03', title='subjectย่อยของกลุ่มร่วมดำเนินการ',
         intro='ใช้เมื่อ ผอ.สำนักมอบหมายกลุ่มร่วมดำเนินการ ระบบแยกsubjectย่อยให้แต่ละกลุ่มร่วม ซึ่งมอบหมายนิติกรและรายงานผลแยกกัน '
               'แล้วเสนอตรงถึง ผอ.สำนัก (ไม่ผ่านธุรการ) ผลรายงานถูกบันทึกในไทม์ไลน์ของsubjectหลัก',
         steps=[
             ('1', 'ระบบ CGTS', 'สร้างsubjectย่อยเลข <เลขหลัก>-N ผูกกับsubjectหลัก และแจ้งเตือน ผอ.กลุ่มร่วม',
              'subjectย่อยมีข้อมูลและไฟล์อ้างอิงsubjectหลัก', '–'),
             ('2', 'ผอ.กลุ่มร่วม', 'ออกเลขรับภายในกลุ่ม และมอบหมายนิติกรของกลุ่มตน',
              'ผอ.กลุ่มร่วมเห็นเฉพาะsubjectย่อยของกลุ่มตน', 'มอบหมายนิติกร 1 วัน'),
             ('3', 'นิติกร (กลุ่มร่วม)', 'ตรวจข้อเท็จจริงในส่วนที่รับผิดชอบ และบันทึกร่างรายงาน',
              'สถานะsubjectย่อย "จัดทำรายงาน"', 'ตรวจข้อเท็จจริง 15 วัน'),
             ('4', 'นิติกร (กลุ่มร่วม)', 'ส่งรายงานผลของsubjectย่อยถึง ผอ.กลุ่มร่วม', 'รายงานถูกล็อก', '–'),
             ('5', 'ผอ.กลุ่มร่วม', 'พิจารณารายงานผล — ไม่เห็นชอบ: ส่งกลับแก้ไข', 'ปลดล็อกรายงานให้นิติกรแก้ไข', '–'),
             ('6', 'ผอ.กลุ่มร่วม', 'เสนอรายงานตรงถึง ผอ.สำนัก (ไม่ผ่านธุรการ)',
              'เริ่ม SLA เสนอผู้บังคับบัญชาของsubjectย่อย', 'เสนอผู้บังคับบัญชา 5 วัน'),
             ('7', 'ระบบ CGTS', 'บันทึก "กลุ่มร่วมดำเนินการรายงานผลถึง ผอ.สำนัก" ลงไทม์ไลน์ของsubjectหลัก',
              'ผู้เกี่ยวข้องกับsubjectหลักเห็นความคืบหน้าของกลุ่มร่วม', '–'),
             ('8', 'ผอ.สำนัก', 'พิจารณารายงานผลของsubjectย่อย แล้วสั่งการตาม FC-02 ขั้นที่ 10',
              'ทางเลือกเดียวกับsubjectหลัก', '–'),
         ]),
    dict(code='FC-04', title='งานบริหารงานทั่วไป (สายเจ้าหน้าที่ธุรการ)',
         intro='ใช้กับsubjectที่มอบหมายกลุ่มงานบริหารงานทั่วไป ไม่ผ่าน ผอ.กลุ่มและนิติกร — ผอ.สำนักมอบหมายเจ้าหน้าที่ธุรการโดยตรง '
               'ระบบใช้ขั้น SLA ชุด "ga_" แทนชุดของสายนิติกร',
         steps=[
             ('1', 'ผอ.สำนัก', 'ระบุเจ้าหน้าที่ธุรการผู้ดำเนินการ และข้อสั่งการ',
              'เจ้าหน้าที่ได้รับแจ้งเตือน', 'มอบหมายเจ้าหน้าที่ธุรการ 1 วัน'),
             ('2', 'เจ้าหน้าที่ธุรการ', 'ดำเนินการตามข้อสั่งการ และบันทึกร่างรายงานการดำเนินงาน (ข้อความหรือไฟล์แนบอย่างน้อย 1 อย่าง)',
              'สถานะ "จัดทำรายงาน"; เริ่ม SLA ดำเนินการตามข้อสั่งการ', 'ดำเนินการตามข้อสั่งการ 10 วัน'),
             ('3', 'เจ้าหน้าที่ธุรการ', 'จัดทำรายงานการดำเนินงาน', 'ไฟล์แนบเก็บในคลังสำนวน', '–'),
             ('4', 'เจ้าหน้าที่ธุรการ', 'ส่งรายงานถึง ผอ.สำนัก',
              'รายงานถูกล็อก; เสร็จขั้นดำเนินการ; เริ่ม SLA เสนอผู้บังคับบัญชา', 'เสนอผู้บังคับบัญชา 3 วัน'),
             ('5', 'หัวหน้าธุรการ', 'กรณีเสนอผ่านหัวหน้าธุรการ: เสนอรายงานถึง ผอ.สำนัก',
              'ไทม์ไลน์ "หัวหน้าธุรการเสนอรายงานถึง ผอ.สำนัก"', 'เสนอผู้บังคับบัญชา 3 วัน'),
             ('6', 'ผอ.สำนัก', 'พิจารณาและสั่งการ: ให้ดำเนินการเพิ่มเติม / ส่งหน่วยงานภายนอก (FC-05) / Close subject (FC-06)',
              'ข้อสั่งการบันทึกลงไทม์ไลน์', 'สั่งการ 2 วัน'),
         ]),
    dict(code='FC-05', title='การส่งรายงานให้หน่วยงานภายนอกและการลงนาม',
         intro='ใช้เมื่อ ผอ.สำนักสั่งส่งรายงานให้หน่วยงานภายนอก หัวหน้าธุรการนำเอกสารออกเพื่อรอเลขาธิการ กอศ. (หรือผู้ทำหน้าที่แทน) ลงนาม '
               'หากลงนามแล้วsubjectเสร็จสิ้นทันที หากถูกตีกลับ ส่งนิติกรแก้ไขแล้วเสนอใหม่ตามขั้นตอนเดิม (FC-02 ขั้นที่ 5)',
         steps=[
             ('1', 'ผอ.สำนัก', 'สั่งส่งรายงานถึงหน่วยงานภายนอก ระบุหน่วยงานและข้อสั่งการ (แนบไฟล์ได้)',
              'บันทึกหน่วยงานปลายทางและเวลาสั่ง; แจ้งหัวหน้าธุรการ ผอ.กลุ่ม และนิติกร; เริ่ม SLA ออกคำสั่ง', 'ออกคำสั่ง 3 วัน'),
             ('2', 'หัวหน้าธุรการ', 'จัดเตรียมและนำเอกสารส่งออกจากสำนัก',
              'ไทม์ไลน์ "หัวหน้าธุรการส่งเอกสารออกจากสำนัก"; สถานะรอลงนาม', '–'),
             ('3', 'หัวหน้าธุรการ', 'หนังสือนำส่งและรายงานผลถึงหน่วยงานภายนอก', 'ไฟล์เอกสารเก็บในคลังสำนวน', '–'),
             ('4', 'เลขาธิการ กอศ. / หน่วยงานภายนอก', 'พิจารณาลงนาม', '(ดำเนินการนอกระบบ)', '–'),
             ('5', 'หัวหน้าธุรการ', 'บันทึกการลงนาม: ชื่อ ตำแหน่ง วันที่ลงนาม (ไม่เป็นวันในอนาคต) และไฟล์แนบ',
              'ตรวจความครบถ้วนของชื่อ ตำแหน่ง และวันที่', '–'),
             ('6', 'ระบบ CGTS', 'Close subjectอัตโนมัติ',
              'สถานะ "เสร็จสิ้น" ความคืบหน้า 100%; บันทึก "เก็บsubjectเสร็จสิ้น"; แจ้ง ผอ.สำนัก ผอ.กลุ่ม และนิติกร', '–'),
             ('7', 'หัวหน้าธุรการ', 'กรณีถูกตีกลับ: บันทึกผลและเลือกนิติกรผู้แก้ไข (ค่าเริ่มต้นคนเดิม)',
              'ไทม์ไลน์ "ถูกตีกลับให้แก้ไข — ส่งนิติกรแก้ไข"', '–'),
             ('8', 'นิติกร', 'แก้ไขรายงานตามข้อสังเกต แล้วเสนอใหม่ตาม FC-02 ขั้นที่ 5 เป็นต้นไป', 'รายงานปลดล็อกให้แก้ไข', '–'),
         ]),
    dict(code='FC-06', title='การClose subject เก็บsubject และดำเนินการเป็นsubjectใหม่',
         intro='ใช้เมื่อ ผอ.สำนักออกคำสั่ง/สั่งClose subject หัวหน้าธุรการพิจารณาเก็บsubjectเสร็จสิ้น (ออกหนังสือแจ้งผลได้) '
               'หรือนำกลับมาดำเนินการเป็นsubjectใหม่ ซึ่งออกเลขทะเบียนใหม่และกลับเข้าสู่ FC-01',
         steps=[
             ('1', 'ผอ.สำนัก', 'ออกคำสั่ง/สั่งClose subject (ทำเครื่องหมายขั้นออกคำสั่งเสร็จสิ้น) '
              '— หากยกเลิกคำสั่ง subjectกลับสู่สถานะ "จัดทำรายงาน"',
              'บันทึก audit "ออกคำสั่ง — Close subject"', 'ออกคำสั่ง 3 วัน / สั่งการ 2 วัน'),
             ('2', 'ระบบ CGTS', 'ปรับสถานะเป็นเสร็จสิ้น และแจ้งเตือนหัวหน้าธุรการ',
              'สถานะ "เสร็จสิ้น"; หัวหน้าธุรการได้รับแจ้ง "โปรดพิจารณาเก็บsubjectหรือดำเนินการเป็นsubjectใหม่"', '–'),
             ('3', 'ผู้ร้องเรียน', 'Track statusออนไลน์ด้วยรหัสติดตาม', 'แสดง "ดำเนินการเสร็จสิ้น"', '–'),
             ('4', 'หัวหน้าธุรการ', 'พิจารณาsubjectที่ปิดแล้ว', 'เห็นในรายการsubjectเสร็จสิ้น', '–'),
             ('5', 'ระบบ CGTS (ตามคำสั่งหัวหน้าธุรการ)', 'ดำเนินการเป็นsubjectใหม่: ออกเลขทะเบียนใหม่ สำเนาsubjectและไฟล์ทั้งหมด '
              '(subjectทดสอบได้เลข -TEST)',
              'subjectใหม่สถานะ "รับsubject" อ้างอิงsubjectเดิม; subjectเดิมถูกจัดเก็บ → กลับเข้า FC-01', 'รับsubject 1 วัน'),
             ('6', 'หัวหน้าธุรการ', 'เก็บsubjectเสร็จสิ้น', 'ไทม์ไลน์ "เก็บsubjectเสร็จสิ้น"', '–'),
             ('7', 'หัวหน้าธุรการ', 'จัดทำหนังสือส่งถึงเลขาธิการ/รองเลขาธิการ หรือหน่วยงานภายนอก (ถ้ามี)',
              'ไทม์ไลน์ "จัดทำหนังสือส่ง"', '–'),
         ]),
]

TYPES = [
    ('ก', 'subjectที่ไม่รับไว้พิจารณา', 'FC-01 (ขั้นที่ 1–6)', 'ไม่รับsubject'),
    ('ข', 'สำนวนวินัย / นิติการ', 'FC-01 → FC-02 → FC-06', 'เสร็จสิ้น → เก็บsubject'),
    ('ค', 'สำนวนที่มีกลุ่มร่วมดำเนินการ', 'FC-01 → FC-02 (subjectหลัก) + FC-03 (subjectย่อย) → FC-06', 'เสร็จสิ้นทั้งsubjectหลักและsubjectย่อย'),
    ('ง', 'งานบริหารงานทั่วไป', 'FC-01 → FC-04 → FC-06', 'เสร็จสิ้น → เก็บsubject'),
    ('จ', 'subjectที่ต้องเสนอหน่วยงานภายนอกลงนาม', 'FC-02 หรือ FC-04 → FC-05', 'ลงนามแล้ว → เสร็จสิ้นอัตโนมัติ'),
    ('ฉ', 'subjectที่ดำเนินการเป็นsubjectใหม่', 'FC-06 → FC-01', 'เลขทะเบียนใหม่ เริ่มกระบวนการใหม่'),
]

STATUSES = [
    ('received', 'รับsubject', 'ระบบออกเลขทะเบียนแล้ว รอกลั่นกรอง', 'รับsubject'),
    ('screening', 'กลั่นกรอง', 'หัวหน้าธุรการเสนอ ผอ.สำนักพิจารณามอบหมาย', 'อยู่ระหว่างการดำเนินการ'),
    ('rejected', 'ไม่รับsubject', 'ไม่รับไว้พิจารณา — สิ้นสุด', 'อยู่ระหว่างการดำเนินการ*'),
    ('assigned', 'มอบหมายแล้ว', 'มอบหมายกลุ่ม/ผู้รับผิดชอบแล้ว', 'อยู่ระหว่างการดำเนินการ'),
    ('investigating', 'ตรวจข้อเท็จจริง', 'อยู่ระหว่างตรวจข้อเท็จจริง/สอบสวน', 'อยู่ระหว่างการดำเนินการ'),
    ('reporting', 'จัดทำรายงาน', 'มีร่างรายงาน/อยู่ระหว่างเสนอตามสายบังคับบัญชา', 'อยู่ระหว่างการดำเนินการ'),
    ('closed', 'เสร็จสิ้น', 'ออกคำสั่ง/ลงนามแล้ว', 'ดำเนินการเสร็จสิ้น'),
]

SLA = [
    ('receive', 'รับsubject', 'ทุกประเภท', '1'),
    ('propose_dir', 'เสนอ ผอ.สำนัก', 'ทุกประเภท', '2'),
    ('propose_group', 'เสนอ ผอ.กลุ่ม', 'วินัย / นิติการ', '1'),
    ('assign', 'มอบหมายนิติกร', 'วินัย / นิติการ', '1'),
    ('investigate', 'ตรวจข้อเท็จจริง', 'วินัย / นิติการ', '15'),
    ('propose_boss', 'เสนอผู้บังคับบัญชา', 'วินัย / นิติการ', '5'),
    ('order', 'ออกคำสั่ง', 'วินัย / นิติการ', '3'),
    ('ga_assign', 'มอบหมายเจ้าหน้าที่ธุรการ', 'บริหารงานทั่วไป', '1'),
    ('ga_execute', 'ดำเนินการตามข้อสั่งการ', 'บริหารงานทั่วไป', '10'),
    ('ga_propose_boss', 'เสนอผู้บังคับบัญชา', 'บริหารงานทั่วไป', '3'),
    ('ga_order', 'สั่งการ', 'บริหารงานทั่วไป', '2'),
]

ROLES = [
    ('ผู้ร้องเรียน / หน่วยงานผู้ส่งsubject', 'ยื่นsubjectและTrack statusด้วยรหัสติดตาม'),
    ('หัวหน้าธุรการ (head_secretary) และผู้ทำหน้าที่แทน', 'รับsubject กลั่นกรอง เกษียนเสนอ ผอ.สำนัก ส่งเอกสารออก บันทึกการลงนาม เก็บsubject และดำเนินการเป็นsubjectใหม่'),
    ('ผอ.สำนัก (dir_admin)', 'พิจารณามอบหมายกลุ่มงาน และพิจารณาสั่งการรายงานผลขั้นสุดท้าย'),
    ('ผอ.กลุ่ม (dir_legal, dir_legal2, dir_legal3)', 'มอบหมายนิติกร พิจารณารายงานผล และเสนอ ผอ.สำนัก — ระดับเดียวกัน ต่างกันที่กลุ่มงาน'),
    ('เจ้าหน้าที่ธุรการ (clerk)', 'ออกเลขรับภายในกลุ่ม เกษียนเสนอ และดำเนินงานบริหารงานทั่วไปตามข้อสั่งการ'),
    ('นิติกร (officer)', 'ตรวจข้อเท็จจริง/สอบสวน จัดทำและแก้ไขรายงานผล — เห็นเฉพาะsubjectที่ได้รับมอบหมาย'),
    ('ระบบ CGTS', 'ออกเลขทะเบียน แจ้งเตือน นับ SLA ปรับสถานะ บันทึกไทม์ไลน์และ audit log'),
]

SYMBOLS = [
    ('term', 'เริ่มต้น', 'จุดเริ่มต้น / สิ้นสุด (Terminator)', 'จุดเริ่มหรือจุดสิ้นสุดของกระบวนการ'),
    ('proc', 'กิจกรรม', 'กระบวนการ (Process)', 'กิจกรรมหรือการดำเนินการ 1 ขั้น'),
    ('dec', 'เงื่อนไข?', 'การตัดสินใจ (Decision)', 'จุดพิจารณาที่มีทางออกตามเงื่อนไข (ระบุคำตอบบนเส้นทาง)'),
    ('io', 'ข้อมูล', 'ข้อมูล (Data / Input-Output)', 'ข้อมูลที่รับเข้าหรือแสดงผลผ่านระบบ'),
    ('manual', 'บันทึก', 'การป้อนข้อมูลด้วยมือ (Manual input)', 'เจ้าหน้าที่บันทึกข้อมูลเข้าระบบเอง'),
    ('doc', 'เอกสาร', 'เอกสาร (Document)', 'เอกสาร/รายงาน/หนังสือที่เกิดขึ้นในขั้นนั้น'),
    ('conn', 'A', 'ตัวเชื่อม (Connector)', 'เชื่อมเส้นทางไปหรือมาจากผังงานอื่น (ระบุรหัสผัง)'),
    ('line', '', 'เส้นแสดงทิศทาง (Flow line)', 'ลำดับการไหลของงาน ตามทิศทางหัวลูกศร'),
    ('badge', '', 'หมายเลขขั้นตอน', 'อ้างอิงลำดับขั้นในตารางคำอธิบายใต้ผังงาน (ไม่ใช่สัญลักษณ์ ISO 5807)'),
]

# ───────────────────────── build ─────────────────────────

def build():
    os.makedirs(IMG, exist_ok=True)
    for f in charts.ALL:
        c = f(); c.render(os.path.join(IMG, f'{c.code}.png'))
    for k, lbl, *_ in SYMBOLS:
        pth = os.path.join(IMG, f'sym_{k}.png')
        if k == 'line': flowkit.legend_line(pth)
        elif k == 'badge': flowkit.legend_badge(pth)
        else: flowkit.legend_symbol(k, pth, lbl)

    doc = Document()
    st = doc.styles
    style_font(st['Normal'], 16)
    st['Normal'].paragraph_format.space_after = Pt(4)
    style_font(st['Heading 1'], 20, True, MAROON)
    style_font(st['Heading 2'], 17, True, RGBColor(0x33, 0x33, 0x33))
    style_font(st['List Bullet'], 16)
    for hs, b, a in (('Heading 1', 14, 6), ('Heading 2', 10, 4)):
        st[hs].paragraph_format.space_before = Pt(b)
        st[hs].paragraph_format.space_after = Pt(a)
        st[hs].paragraph_format.keep_with_next = True

    sec = doc.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2.5)
    sec.top_margin, sec.bottom_margin = Cm(2.0), Cm(1.8)
    sec.header_distance, sec.footer_distance = Cm(0.8), Cm(0.8)

    # header — กรอบควบคุมเอกสาร
    hdr = sec.header
    hp = hdr.paragraphs[0]
    ht = hdr.add_table(rows=2, cols=3, width=Cm(16))
    ht.style = 'Table Grid'
    cell_margins(ht, 20, 20, 80, 80)
    vals = [['สำนักนิติการ — ระบบติดตามsubjectร้องเรียนและสำนวน (CGTS)', f'เอกสารเลขที่: {DOC_NO}', 'หน้า '],
            ['วิธีปฏิบัติงาน: ผังงานการดำเนินsubject/สำนวน', f'แก้ไขครั้งที่: {REV}', f'วันที่มีผล: {EFF}']]
    for r in range(2):
        for c in range(3):
            cell = ht.cell(r, c)
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            add_runs(p, vals[r][c], 13, r == 0 and c == 0)
            if r == 0 and c == 2:
                run = p.add_run(); set_font(run, 13); field(run, 'PAGE')
                run = p.add_run(' / '); set_font(run, 13)
                run = p.add_run(); set_font(run, 13); field(run, 'NUMPAGES')
    set_col_widths(ht, [7.6, 3.6, 4.8])
    hp._element.getparent().remove(hp._element)
    hdr.add_paragraph().paragraph_format.space_after = Pt(0)

    fp = sec.footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    add_runs(fp, 'เอกสารควบคุม — ฉบับพิมพ์ถือเป็นสำเนาไม่ควบคุม ตรวจสอบฉบับล่าสุดก่อนใช้งาน', 12, color=RGBColor(0x77, 0x77, 0x77))

    # ── ปก / ข้อมูลเอกสาร
    para(doc, '', after=40)
    para(doc, 'วิธีปฏิบัติงาน (Work Instruction)', 20, True, WD_ALIGN_PARAGRAPH.CENTER, color=MAROON, after=6)
    para(doc, 'ผังงานการดำเนินsubjectและสำนวน', 30, True, WD_ALIGN_PARAGRAPH.CENTER, after=2)
    para(doc, 'จำแนกตามCategory/Subject จนสิ้นสุดกระบวนการ', 22, False, WD_ALIGN_PARAGRAPH.CENTER, after=2)
    para(doc, 'ระบบติดตามsubjectร้องเรียนและสำนวน (CGTS) — สำนักนิติการ', 18, False, WD_ALIGN_PARAGRAPH.CENTER, after=24)
    para(doc, 'สัญลักษณ์ผังงานตาม ISO 5807:1985  ·  รูปแบบเอกสารควบคุมตาม ISO 9001:2015 ข้อ 7.5', 16, False,
         WD_ALIGN_PARAGRAPH.CENTER, after=30, color=RGBColor(0x55, 0x55, 0x55))

    table(doc, ['รายการ', 'รายละเอียด'], [
        ('เลขที่เอกสาร', DOC_NO),
        ('แก้ไขครั้งที่', REV),
        ('วันที่มีผลบังคับใช้', EFF),
        ('จัดทำจาก', 'ตรรกะการทำงานจริงของระบบ CGTS (API และฐานข้อมูล) ณ วันที่จัดทำ'),
        ('วัตถุประสงค์การใช้', 'ตรวจสอบว่าการทำงานของระบบสอดคล้องกับลักษณะการใช้งานที่ผู้ใช้คาดหวัง (User Acceptance)'),
    ], [4.5, 11.5], 15)

    para(doc, 'การอนุมัติเอกสาร', 17, True, before=10, after=4, keep=True)
    table(doc, ['', 'จัดทำโดย', 'ทบทวนโดย', 'อนุมัติโดย'], [
        ('ลงชื่อ', '\n\n', '\n\n', '\n\n'),
        ('ชื่อ-สกุล', '(..............................)', '(..............................)', '(..............................)'),
        ('ตำแหน่ง', '', '', ''),
        ('วันที่', '....../....../......', '....../....../......', '....../....../......'),
    ], [2.8, 4.4, 4.4, 4.4], 15, center_cols=(1, 2, 3))

    # ── 1-5
    heading(doc, '1. วัตถุประสงค์', 1, new_page=True)
    para(doc, 'เพื่อแสดงลำดับการดำเนินsubjectร้องเรียนและสำนวนแต่ละประเภทที่มีเส้นทางแตกต่างกัน ตั้งแต่รับsubjectจนสิ้นสุดกระบวนการ '
              'ในรูปแบบผังงานมาตรฐาน ใช้เป็นเกณฑ์ตรวจสอบว่าระบบทำงานสอดคล้องกับลักษณะการใช้งานที่ผู้ใช้คาดหวัง '
              'และใช้อ้างอิงในการฝึกอบรมผู้ใช้งาน')
    heading(doc, '2. ขอบเขต', 1)
    para(doc, 'ครอบคลุมsubjectทุกประเภทที่รับเข้าระบบ CGTS ได้แก่ subjectที่ไม่รับไว้พิจารณา สำนวนวินัย/นิติการ สำนวนที่มีกลุ่มร่วมดำเนินการ '
              'งานบริหารงานทั่วไป subjectที่ต้องเสนอหน่วยงานภายนอกลงนาม และsubjectที่นำกลับมาดำเนินการเป็นsubjectใหม่ '
              'ไม่ครอบคลุมงานตั้งค่าระบบ การจัดการผู้ใช้ และการสำรองข้อมูล')
    heading(doc, '3. เอกสารอ้างอิง', 1)
    bullets(doc, [
        'ISO 5807:1985 Information processing — Documentation symbols and conventions for data, program and system flowcharts',
        'ISO 9001:2015 ข้อ 4.4 (ระบบบริหารคุณภาพและกระบวนการ) และข้อ 7.5 (ข้อมูลที่เป็นเอกสาร)',
        'ซอร์สโค้ดระบบ CGTS: api/cases.php, api/proposals.php, api/case_report.php, api/case_events.php, db/seed.sql (ตาราง sla_steps)',
    ])
    heading(doc, '4. คำนิยาม', 1)
    table(doc, ['คำศัพท์', 'ความหมาย'], [
        ('subject / สำนวน', 'subjectร้องเรียนหรือหนังสือที่รับเข้าระบบ มีเลขทะเบียนเฉพาะ'),
        ('subjectย่อย', 'subjectที่แยกจากsubjectหลักให้กลุ่มร่วมดำเนินการ เลข <เลขหลัก>-N'),
        ('เกษียน', 'การบันทึกความเห็น/ข้อเสนอเพื่อเสนอผู้บังคับบัญชาพิจารณา'),
        ('ประเภทงาน (track)', 'ลักษณะงานของกลุ่มที่ได้รับมอบหมาย: วินัย/นิติการ (สายนิติกร) หรือบริหารงานทั่วไป (สายธุรการ)'),
        ('SLA', 'กรอบเวลาที่กำหนดของแต่ละขั้น (วันทำการ) ระบบเริ่ม/ปิดการนับอัตโนมัติ และแจ้งเตือนเมื่อใกล้ครบหรือเกินกำหนด'),
        ('ไทม์ไลน์', 'บันทึกเหตุการณ์ของsubjectตามลำดับเวลา (case_events) แสดงในหน้ารายละเอียดsubject'),
        ('ข้อมูลทดสอบ', 'subjectที่ชื่อมีคำว่า (ทดสอบ) และเลขลงท้าย -TEST ใช้ลำดับเลขแยกจากข้อมูลจริง ลบออกได้ทั้งหมด'),
    ], [4.0, 12.0], 15)
    heading(doc, '5. หน้าที่ความรับผิดชอบ', 1)
    table(doc, ['ผู้รับผิดชอบ (บทบาทในระบบ)', 'หน้าที่ในกระบวนการ'], ROLES, [5.5, 10.5], 15)

    heading(doc, '6. สัญลักษณ์ที่ใช้ในผังงาน (ISO 5807)', 1)
    para(doc, 'ผังงานทุกแผ่นเป็นแบบแบ่งช่องตามผู้รับผิดชอบ (Swimlane) อ่านจากบนลงล่าง ช่องแนวตั้งแต่ละช่องคือผู้รับผิดชอบ '
              'เส้นทางระหว่างผังงานเชื่อมด้วยตัวเชื่อมวงกลมที่มีรหัสตัวอักษรเดียวกัน', after=6)
    t = doc.add_table(rows=1, cols=3)
    t.style = 'Table Grid'; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell_margins(t)
    repeat_header(t.rows[0])
    for i, h in enumerate(['สัญลักษณ์', 'ชื่อ', 'ความหมาย']):
        c = t.rows[0].cells[i]; p = c.paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        add_runs(p, h, 15, True, RGBColor(255, 255, 255)); shade(c, '6E1C28')
    for k, _, name, desc in SYMBOLS:
        row = t.add_row(); no_split(row)
        p = row.cells[0].paragraphs[0]; p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        p.add_run().add_picture(os.path.join(IMG, f'sym_{k}.png'), width=Cm(3.2))
        for ci, txt in ((1, name), (2, desc)):
            pp = row.cells[ci].paragraphs[0]; add_runs(pp, txt, 15)
            row.cells[ci].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    set_col_widths(t, [3.8, 5.0, 7.2])
    para(doc, '', after=2)

    heading(doc, '7. Category/Subjectและผังงานที่เกี่ยวข้อง', 1)
    table(doc, ['ประเภท', 'ลักษณะsubject', 'เส้นทางผังงาน', 'จุดสิ้นสุด'], TYPES, [1.6, 5.0, 5.4, 4.0], 15, center_cols=(0,))

    # ── 8 ผังงาน
    heading(doc, '8. ผังงานการดำเนินsubject', 1, new_page=True)
    for i, fl in enumerate(FLOWS):
        heading(doc, f'8.{i + 1} {fl["code"]} {fl["title"]}', 2, new_page=i > 0)
        para(doc, fl['intro'], after=6, keep=True)
        picture(doc, os.path.join(IMG, f'{fl["code"]}.png'), max_h=16.8 if i == 0 else 18.3)
        caption(doc, f'รูปที่ {i + 1}  ผังงาน {fl["code"]} {fl["title"]}')
        para(doc, f'ตารางที่ {i + 1}  คำอธิบายขั้นตอนและจุดตรวจสอบ {fl["code"]}', 15, True, keep=True, after=3)
        table(doc, ['ขั้น', 'ผู้รับผิดชอบ', 'กิจกรรม', 'ผลที่คาดหวังในระบบ', 'SLA', 'ผลตรวจ'],
              [s + (CHECK,) for s in fl['steps']], [1.0, 2.6, 4.9, 4.2, 1.7, 1.6], 13, center_cols=(0,))

    # ── 9 สถานะ & SLA
    heading(doc, '9. สถานะของsubjectและกรอบเวลา (SLA)', 1, new_page=True)
    para(doc, '9.1 สถานะของsubjectในระบบ', 17, True, keep=True, after=3)
    table(doc, ['รหัสสถานะ', 'ชื่อสถานะ', 'ความหมาย', 'ผู้ร้องเห็นเป็น'], STATUSES, [2.8, 3.0, 6.2, 4.0], 14)
    para(doc, '* หน้าติดตามสาธารณะแสดงเพียง 3 ระดับ ผู้ตรวจควรยืนยันว่าsubjectที่ "ไม่รับsubject" แสดงผลto ผู้ร้องตามที่คาดหวัง', 14,
         color=RGBColor(0x55, 0x55, 0x55), after=8)
    para(doc, '9.2 ขั้นตอนและกรอบเวลา (ค่าเริ่มต้น — ปรับได้ที่ตั้งค่าระบบ › SLA)', 17, True, keep=True, after=3)
    table(doc, ['รหัสขั้น', 'ชื่อขั้น', 'ประเภทงาน', 'กรอบเวลา (วัน)'], SLA, [3.6, 5.0, 4.4, 3.0], 14, center_cols=(3,))

    heading(doc, '10. บันทึกผลการตรวจสอบ', 1)
    para(doc, 'ให้ผู้ตรวจทดลองดำเนินsubjectจริงหรือข้อมูลทดสอบ (เลข -TEST) ตามผังงานแต่ละแผ่น ทำเครื่องหมายในช่อง "ผลตรวจ" ของตารางที่ 1–6 '
              'และสรุปข้อแตกต่างระหว่างระบบกับความคาดหวังของผู้ใช้ตามตารางด้านล่าง', after=6)
    table(doc, ['ลำดับ', 'ผังงาน / ขั้น', 'สิ่งที่พบ (ระบบ vs ความคาดหวัง)', 'ข้อเสนอแก้ไข', 'ผู้รับผิดชอบ'],
          [(str(i), '', '', '', '') for i in range(1, 7)], [1.2, 2.6, 5.6, 4.0, 2.6], 14, center_cols=(0,))

    heading(doc, '11. ประวัติการแก้ไขเอกสาร', 1)
    table(doc, ['แก้ไขครั้งที่', 'วันที่', 'รายละเอียดการแก้ไข', 'ผู้จัดทำ'], [
        (REV, EFF, 'จัดทำครั้งแรก — ผังงาน FC-01 ถึง FC-06 จากตรรกะการทำงานของระบบ CGTS', ''),
    ], [2.4, 3.2, 7.4, 3.0], 14, center_cols=(0,))

    doc.save(OUT)
    print('saved', OUT)


if __name__ == '__main__':
    build()
