import fs from 'fs';

export class CSVParser {
  /** First line = header. Blank lines and lines starting with '#' are ignored. */
  static async parseData(file: string, delimiter = '|'): Promise<Record<string, string>[]> {
    const lines = (await fs.promises.readFile(file, 'utf8'))
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.trim().startsWith('#'));
    const [header, ...rows] = lines;
    if (!header) return [];
    const keys = header.split(delimiter).map((k) => k.trim());
    return rows.map((line) => {
      const cells = line.split(delimiter);
      return Object.fromEntries(keys.map((k, i) => [k, (cells[i] ?? '').trim()]));
    });
  }
}
