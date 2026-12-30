import { download } from '../../lib/api';

/** Tells a spreadsheet that the file is UTF-8; without it names with accents are garbled. */
const BYTE_ORDER_MARK = '\uFEFF';

/** The browser reads the file after the click, some only when the person has chosen a place for it. */
const KEEP_MS = 60_000;

/** Fetches the file and gives it to the browser to save. Returns its name. */
export async function saveExport(path: string): Promise<string> {
  const { bytes, fileName } = await download(path);
  const address = URL.createObjectURL(new Blob([BYTE_ORDER_MARK, bytes], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = address;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), KEEP_MS);
  return fileName;
}
