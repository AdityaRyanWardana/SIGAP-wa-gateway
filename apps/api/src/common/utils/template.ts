/**
 * Ekstraksi daftar variabel {{nama_variabel}} secara otomatis dari isi pesan template (FR-16).
 */
export function extractTemplateVariables(isiPesan: string): string[] {
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(isiPesan)) !== null) {
    if (match[1]) found.add(match[1]);
  }
  return Array.from(found);
}

/**
 * Render template pesan dengan mengganti placeholder {{variabel}} menggunakan objek variables.
 */
export function renderTemplateMessage(
  isiPesan: string,
  variables: Record<string, string | number> = {}
): string {
  return isiPesan.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (full, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : full;
  });
}

