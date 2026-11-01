import { Readable } from 'node:stream';
import { readCsv, type CsvStats } from './csv';

const streamOf = (text: string) => Readable.from([Buffer.from(text, 'utf8')]);

async function collect(text: string, stats?: CsvStats) {
  const rows = [];
  for await (const row of readCsv(streamOf(text), stats)) rows.push(row);
  return rows;
}

describe('readCsv', () => {
  it('tolerates stray quotes inside unquoted values', async () => {
    expect(await collect('a,b\n1,2"bis\n')).toEqual([{ a: '1', b: '2"bis' }]);
  });

  it('counts rows whose column count differs from the header', async () => {
    const stats = { malformedRows: 0 };
    const rows = await collect('a,b\n1,2\n3\n4,5,6\n', stats);
    expect(rows).toEqual([{ a: '1', b: '2' }, { a: '3' }, { a: '4', b: '5' }]);
    expect(stats.malformedRows).toBe(2);
  });

  it('closes the stream when the reader stops early', async () => {
    const stream = streamOf('a\n1\n2\n3\n');
    for await (const row of readCsv(stream)) {
      expect(row).toEqual({ a: '1' });
      break;
    }
    expect(stream.destroyed).toBe(true);
  });

  it('propagates stream errors', async () => {
    const stream = new Readable({
      read() {
        this.destroy(new Error('disque illisible'));
      },
    });
    await expect(async () => {
      for await (const _row of readCsv(stream)) {
        /* rien */
      }
    }).rejects.toThrow('disque illisible');
  });
});
