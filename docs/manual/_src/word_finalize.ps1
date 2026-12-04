param($docx, $pdf)
$w = New-Object -ComObject Word.Application
$w.Visible = $false
$w.DisplayAlerts = 0
try {
  $d = $w.Documents.Open($docx)
  foreach ($t in $d.TablesOfContents) { $t.Update() }
  $d.Fields.Update() | Out-Null
  # ข้อความ TOC ที่ Word สร้าง → ภาษาไทย (ไม่ขีดเส้นแดง)
  foreach ($t in $d.TablesOfContents) { $t.Range.LanguageID = 1054; $t.Range.Font.Name = 'TH Sarabun New'; $t.Range.Font.NameBi = 'TH Sarabun New'; $t.Range.Font.NameOther = 'TH Sarabun New' }
  $d.Save()
  # PDF สำหรับโรงพิมพ์: OptimizeFor=0 (print), bookmarks จากหัวข้อ, ฝังฟอนต์/bitmap ฟอนต์ที่ฝังไม่ได้
  $d.ExportAsFixedFormat($pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 1, $true, $true, $false)
  "pages: " + $d.ComputeStatistics(2)
  "spelling: " + $d.SpellingErrors.Count
  $d.Close()
} finally { $w.Quit() }
