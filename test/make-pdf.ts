// The smallest real PDF that puts words where a test wants them.
export type Placed = [text: string, x: number, y: number, size?: number]

export function makePdf(pages: Placed[][], { locked = false } = {}): Buffer {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  for (const [i, page] of pages.entries()) {
    const words = page.map(([text, x, y, size = 12]) => `BT /F ${size} Tf ${x} ${y} Td (${text.replace(/[\\()]/g, '\\$&')}) Tj ET`).join('\n')
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${words.length} >>\nstream\n${words}\nendstream`)
  }
  // Any password check this file asks for will fail.
  const nobody = '00'.repeat(32)
  if (locked) objects.push(`<< /Filter /Standard /V 1 /R 2 /P -4 /O <${nobody}> /U <${nobody}> >>`)
  let file = '%PDF-1.4\n'
  const starts = objects.map((object, i) => {
    const start = file.length
    file += `${i + 1} 0 obj\n${object}\nendobj\n`
    return start
  })
  const table = file.length
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`
  const id = '<00112233445566778899aabbccddeeff>'
  file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R${locked ? ` /Encrypt ${objects.length} 0 R /ID [${id} ${id}]` : ''} >>\nstartxref\n${table}\n%%EOF`
  return Buffer.from(file, 'latin1')
}
