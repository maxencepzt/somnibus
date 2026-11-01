import { parse } from 'csv-parse';
import type { Readable } from 'node:stream';

export type CsvRow = Readonly<Record<string, string | undefined>>;

export interface CsvStats {
  /** Lignes dont le nombre de colonnes diffère de l'en-tête (lues quand même, colonnes en trop ignorées). */
  malformedRows: number;
}

/**
 * Lit un fichier CSV GTFS ligne à ligne (en flux) : en-tête obligatoire, BOM toléré,
 * espaces autour des valeurs supprimés, lignes vides ignorées, guillemets isolés tolérés.
 * Le flux est fermé même si le lecteur s'arrête avant la fin.
 */
export async function* readCsv(stream: Readable, stats?: CsvStats): AsyncGenerator<CsvRow> {
  const parser = stream.pipe(
    parse({
      columns: (header: string[]) => header.map((h) => h.trim()),
      bom: true,
      trim: true,
      skip_empty_lines: true,
      relax_column_count: true,
      relax_quotes: true,
    }),
  );
  stream.on('error', (error) => parser.destroy(error));
  try {
    for await (const row of parser) yield row as CsvRow;
  } finally {
    if (stats) stats.malformedRows += parser.info.invalid_field_length;
    parser.destroy();
    stream.destroy();
  }
}
