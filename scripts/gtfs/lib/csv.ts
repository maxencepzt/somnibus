import { parse } from 'csv-parse';
import type { Readable } from 'node:stream';

export type CsvRow = Readonly<Record<string, string | undefined>>;

/**
 * Lit un fichier CSV GTFS ligne à ligne (en flux) : en-tête obligatoire, BOM toléré,
 * espaces autour des valeurs supprimés, lignes vides ignorées.
 */
export async function* readCsv(stream: Readable): AsyncGenerator<CsvRow> {
  const parser = stream.pipe(
    parse({
      columns: (header: string[]) => header.map((h) => h.trim()),
      bom: true,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
    }),
  );
  stream.on('error', (error) => parser.destroy(error));
  for await (const row of parser) yield row as CsvRow;
}
